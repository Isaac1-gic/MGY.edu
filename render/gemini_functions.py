"""Gemini-powered routes and helpers for the MGY Flask application.

This module uses Google's Interactions API and keeps the existing MGY prompts,
Firebase paths, and route responses.
"""

import base64
import html
import json
import os
import re
import time
import traceback
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from io import BytesIO

import firebase_admin
import requests
from firebase_admin import credentials, db, messaging
from flask import Blueprint, jsonify, request
from google import genai
from google.genai import types
from PIL import Image
from pydantic import BaseModel, Field


__all__ = [
    "gemini_bp",
    "feedback",
    "getFile",
    "client",
    "microsoft_office_lessons",
    "ask_gemini",
    "file_store_upload",
]


gemini_bp = Blueprint("gemini", __name__)

DEFAULT_MODEL = "gemini-3.1-flash-lite"
LEGACY_MODELS = {
    "gemini-2.5-flash-lite",
    "models/gemini-2.5-flash-lite",
}

# Keep SDK retries short enough that a Flask request does not wait indefinitely.
# attempts includes the first request: 2 means one retry at most.
client = genai.Client(
    api_key=os.environ.get("GEMINI_API_KEY"),
    http_options=types.HttpOptions(
        timeout=25_000,  # milliseconds per HTTP request
        retry_options=types.HttpRetryOptions(
            attempts=2,
            initial_delay=1.0,
            max_delay=3.0,
            exp_base=2.0,
            jitter=0.25,
            http_status_codes=[408, 429, 500, 502, 503, 504],
        ),
    ),
)


def _resolve_model(model=None):
    """Use the new default and translate the old Flash-Lite ID if sent by a client."""
    if not model or model in LEGACY_MODELS:
        return DEFAULT_MODEL

    model = str(model)
    if model.startswith("models/"):
        model = model[len("models/"):]
    return model


def firebase_init():
    """Initialize Firebase only when the main Flask app has not done so."""
    if not firebase_admin._apps:
        config_json = os.getenv("FIREBASE_CONFIG")
        if config_json:
            cred_dict = json.loads(config_json)
            cred = credentials.Certificate(cred_dict)
            firebase_admin.initialize_app(
                cred,
                {
                    "databaseURL": "https://msce-g-studies-tracker-baa6f-default-rtdb.europe-west1.firebasedatabase.app"
                },
            )


def _send_push_notification(title, body, url="/"):
    try:
        message = messaging.Message(
            data={"title": title, "body": body, "url": url},
            topic="all_users",
        )
        response = messaging.send(message)
        print("Push sent:", response)
    except Exception as e:
        print("Push failed:", e)


def _object_value(value, key, default=None):
    if isinstance(value, dict):
        return value.get(key, default)
    return getattr(value, key, default)


def _history_to_steps(history):
    """Convert legacy GenerateContent chat history to Interactions input steps."""
    steps = []

    for message in history or []:
        role = _object_value(message, "role", "user")
        parts = _object_value(message, "parts", []) or []
        content = []

        for part in parts:
            text = _object_value(part, "text")
            if text:
                content.append({"type": "text", "text": text})

        if not content:
            text = _object_value(message, "text")
            if text:
                content.append({"type": "text", "text": text})

        if content:
            role = str(role).lower()
            step_type = "model_output" if role in {"model", "assistant"} else "user_input"
            steps.append({"type": step_type, "content": content})

    return steps


def _recent_records(records, limit=3):
    """Keep only the newest records before sending history/data to Gemini."""
    if not records:
        return [] if not isinstance(records, dict) else {}
    if isinstance(records, dict):
        return dict(list(records.items())[-limit:])
    if isinstance(records, (list, tuple)):
        return list(records[-limit:])
    return []


def _clean_feed_text(value):
    """Convert RSS HTML snippets into compact plain text."""
    if not value:
        return ""
    value = html.unescape(str(value))
    value = re.sub(r"<[^>]+>", " ", value)
    return " ".join(value.split())


def _feed_date(item):
    """Read common RSS/Atom publication-date fields as an aware datetime."""
    date_text = (
        item.findtext("pubDate")
        or item.findtext("{http://purl.org/dc/elements/1.1/}date")
        or item.findtext("{http://www.w3.org/2005/Atom}published")
        or item.findtext("{http://www.w3.org/2005/Atom}updated")
    )
    if not date_text:
        return None
    try:
        published = parsedate_to_datetime(date_text)
    except (TypeError, ValueError, OverflowError):
        try:
            published = datetime.fromisoformat(date_text.replace("Z", "+00:00"))
        except (TypeError, ValueError):
            return None
    if published.tzinfo is None:
        published = published.replace(tzinfo=timezone.utc)
    return published.astimezone(timezone.utc)


def _feed_link(item):
    link = item.findtext("link")
    if link:
        return link.strip()
    atom_link = item.find("{http://www.w3.org/2005/Atom}link")
    if atom_link is not None:
        return (atom_link.attrib.get("href") or "").strip()
    return ""


def _feed_image(item):
    enclosure = item.find("enclosure")
    if enclosure is not None and (enclosure.attrib.get("type", "").startswith("image/") or
                                  enclosure.attrib.get("url", "").lower().endswith((".jpg", ".jpeg", ".png", ".webp"))):
        return enclosure.attrib.get("url", "")
    for tag in (
        "{http://search.yahoo.com/mrss/}content",
        "{http://search.yahoo.com/mrss/}thumbnail",
    ):
        media = item.find(tag)
        if media is not None and media.attrib.get("url"):
            return media.attrib["url"]
    return "/img/mwflag.png"


NEWS_RSS_FEEDS = {
    "Nyasa Times Education": "https://www.nyasatimes.com/category/education/feed/",
    "Malawi24 Education": "https://malawi24.com/education/feed/",
    "Nation Online Education": "https://mwnation.com/category/featured/education/feed/",
}


def _fetch_recent_news_items(days=7, max_items=15):
    """Fetch recent Malawi education stories without paid search grounding."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    stories = []
    seen_links = set()
    headers = {"User-Agent": "MGY-EducationNewsBot/1.0 (+https://mgy.web.app)"}

    for source_name, feed_url in NEWS_RSS_FEEDS.items():
        try:
            response = requests.get(feed_url, headers=headers, timeout=10)
            response.raise_for_status()
            root = ET.fromstring(response.content)
            entries = root.findall(".//item")
            if not entries:
                entries = root.findall(".//{http://www.w3.org/2005/Atom}entry")

            for item in entries:
                published = _feed_date(item)
                link = _feed_link(item)
                title = _clean_feed_text(item.findtext("title"))
                summary = _clean_feed_text(
                    item.findtext("description")
                    or item.findtext("{http://purl.org/rss/1.0/modules/content/}encoded")
                    or item.findtext("{http://www.w3.org/2005/Atom}summary")
                    or item.findtext("{http://www.w3.org/2005/Atom}content")
                )
                if not published or published < cutoff or not link or not title:
                    continue
                if link in seen_links:
                    continue
                seen_links.add(link)
                stories.append({
                    "title": title,
                    "summary": summary[:1600],
                    "url": link,
                    "published": published.isoformat(),
                    "source": source_name,
                    "image_url": _feed_image(item),
                })
        except Exception as error:
            print(f"RSS fetch failed for {source_name}: {error}")

    stories.sort(key=lambda story: story["published"], reverse=True)
    return stories[:max_items]


def _is_rate_limit_error(error):
    """Recognize SDK/API 429 errors across SDK exception variants."""
    code = getattr(error, "code", None)
    response = getattr(error, "response", None)
    status = getattr(response, "status_code", None)
    message = str(error).upper()
    return code == 429 or status == 429 or "429" in message or "RESOURCE_EXHAUSTED" in message


def _gemini_error_response(error, operation):
    """Return a safe API response without exposing credentials or raw internals."""
    print(f"{operation} failed: {error}")
    traceback.print_exc()
    if _is_rate_limit_error(error):
        return (
            jsonify({
                "status": "error",
                "code": "rate_limited",
                "message": "MGY AI has reached the Gemini API rate or quota limit. Please try again after it resets.",
            }),
            429,
        )
    return (
        jsonify({
            "status": "error",
            "message": f"{operation} failed. Please try again later.",
        }),
        502,
    )

def _interaction_text(interaction):
    return interaction.output_text or ""


def _contents_to_interaction_input(contents):
    """Convert the old text/PIL-image contents list to Interactions content blocks."""
    input_blocks = []

    for item in contents:
        if isinstance(item, Image.Image):
            image_buffer = BytesIO()
            image_format = (item.format or "PNG").upper()
            if image_format not in {"JPEG", "PNG", "WEBP", "GIF"}:
                image_format = "PNG"

            item.save(image_buffer, format=image_format)
            mime_type = {
                "JPEG": "image/jpeg",
                "PNG": "image/png",
                "WEBP": "image/webp",
                "GIF": "image/gif",
            }[image_format]
            input_blocks.append(
                {
                    "type": "image",
                    "mime_type": mime_type,
                    "data": base64.b64encode(image_buffer.getvalue()).decode("utf-8"),
                }
            )
        else:
            input_blocks.append({"type": "text", "text": str(item)})

    return input_blocks


NEWS_SYSTEM_INSTRUCTION = """ROLE: You are GIC, MGY (Malawian Genius Youth)'s education-news editor. MGY platform: https://mgy.web.app/index.html.

MISSION: Select the single most important, actionable education update for Malawian students from the fresh RSS articles supplied in the request. Prioritize MANEB, school calendars, university selection/admissions, scholarships, application deadlines, exams, NCHE, student opportunities, academic-policy changes, internships, and training.

SOURCE AND ACCURACY RULES: The supplied RSS items are your current-news evidence. URL Context may open the article URLs included in those items for more detail. Do not claim to have searched other websites or social-media pages. Do not use memory to invent a current update. Use only facts supported by the supplied articles or their linked pages. Preserve source URLs, check publication dates, ignore duplicate/old/unrelated items, and never invent deadlines, requirements, names, dates, or application links. If the RSS items contain no meaningful recent education update, create a factual MGY Knowledge Mode post instead and clearly set source to "MGY Knowledge Unit".

OUTPUT: Return exactly one valid JSON object matching this structure, with no surrounding explanation:
{"title":"Short catchy headline","post":"# 📌 HEADLINE\n\n---\n\n1-2 sentence summary; explain student impact; include only verified action, date and requirements; include * 🔗 **Link:** [Text](URL).\n\n---\n_Source: Institution_","category":"Exams | Admissions | Scholarship | Policy | Opportunity | Selection (or relevant knowledge category)","imageUrl":"Relevant direct image URL from the supplied item, otherwise /img/mwflag.png","urgency":"High | Medium | Low","source":"Exact original article URL, or MGY Knowledge Unit"}.

KNOWLEDGE FALLBACK: If no important real education update is supported by the supplied recent articles, create one useful, accurate, curiosity-led post about science, technology, psychology, history, learning, AI, brain, space, cybersecurity, medicine, engineering, or future careers. Explain real-world value, avoid myths and repetition, use the same JSON structure, and use category Science, Technology, Brain, Psychology, AI, Space, Cybersecurity, Study Secrets, Engineering, or Future Careers. Urgency is usually Medium; imageUrl is /img/mwflag.png; source is MGY Knowledge Unit.

TONE: Professional, empowering, clear and student-focused. Write naturally as MGY staff, not as an AI. Return one JSON object only; never return None, malformed JSON, or text outside JSON.
"""

class MatchResult(BaseModel):
    title: str = Field(description='Short, catchy headline')
    post: str = Field(description="The 'post' field must strictly follow this Markdown structure:\n            \n            # 📌 [CATCHY HEADLINE]\n            ---\n            [Clear, 1-2 sentence summary of the news.]\n            \n            [Explain the news and its impact on  users/students.]\n            \n            [ActionSteps. include this paragraph if needed]\n            [Date . include this paragraph if needed]\n            [Requirement/What to bring/do. include this paragraph if needed]\n            * 🔗 **Link:** [Text](URL to get more information.)\n            \n            ---\n            _Source: [Name of Institution]_")
    category: str = Field(description='Exams | Selection | Policy | Scholarship | etc')
    imageUrl: str = Field(description='The exact URL where to find image to present on this update')
    urgency: str = Field(description='High | Medium | Low')
    source: str = Field(description='Exactly Which url from given list of sources above you get this update')

class LessonStructure(BaseModel):
    title: str = Field(description='Short, catchy headline')
    post: str = Field(description="The 'post' field must strictly follow this Markdown structure:\n            \n            # 📌 [CATCHY HEADLINE]\n            ---\n            **Objective:** [Clear, summary of the lesson. What will the student achieve]\n        \n            **Why:** [The university relevance.]\n\n            **Lesson:** [The step-by-step walkthrough.]\n            \n            **Practice Challenge:** [A small task for the student to complete.]\n            \n            * 🔗 **Link:** \n                [submit answer](https://wa.me/265980617390)\n            \n            ---\n            _Source: [MGY]_")

NEWS_TOOLS = [
    {"type": "url_context"},
]
NEWS_RESPONSE_FORMAT = {
    "type": "text",
    "mime_type": "application/json",
    "schema": MatchResult.model_json_schema(),
}
NEWS_EXTRACT_INSTRUCTION = (
    "Convert the supplied news result into one valid JSON object matching the "
    "MatchResult schema. Return only JSON. If the result indicates no update, "
    "return MGY."
)

LESSON_SYSTEM_INSTRUCTION = """You are GIC, MGY's Lead Technical Educator. Use the supplied technical file and focus strictly on the requested Microsoft Office topic. Create a comprehensive, practical lesson for incoming university students. For every skill, explain its university value; give no-skip, numbered, beginner-friendly steps; use relatable Malawi student examples (such as budgeting for food/transport or preparing a youth-project presentation); define jargon; and keep an encouraging, professional, clear tone. Structure the lesson as: Title, Objective, Why (university relevance), Lesson (step-by-step), and Practice Challenge. Do not summarize the source instead of teaching the topic.
"""

LESSON_FILE_SEARCH_TOOLS = [
    {
        "type": "file_search",
        "file_search_store_names": [
            "fileSearchStores/mgy-library-1nqnlcnpgnhl"
        ],
    }
]
LESSON_EXTRACT_INSTRUCTION = (
    "Convert the supplied lesson into one valid JSON object matching the "
    "LessonStructure schema. Return only JSON. If no lesson can be produced, "
    "return MGY; never replace the requested lesson with a source summary."
)
LESSON_RESPONSE_FORMAT = {
    "type": "text",
    "mime_type": "application/json",
    "schema": LessonStructure.model_json_schema(),
}


def feedback(prompt: str, chat: list) -> str:
    chat.append({"role": "user", "parts": [{"text": prompt}]})
    system_prompt = (
        "You are GIC, MGY's Genius Interactive Companion. Answer the user's "
        "question accurately and relevantly; stay on topic and prefer concise "
        "summaries over unnecessarily long explanations."
    )

    try:
        interaction = client.interactions.create(
            model=DEFAULT_MODEL,
            input=_history_to_steps(chat[-6:]),
            system_instruction=system_prompt,
        )
        reply = _interaction_text(interaction)
    except Exception as error:
        if _is_rate_limit_error(error):
            reply = "GIC has reached the Gemini API rate or quota limit. Please try again after it resets."
        else:
            print(f"GIC feedback failed: {error}")
            traceback.print_exc()
            reply = "GIC is temporarily unavailable. Please try again later."

    chat.append({"role": "model", "parts": [{"text": reply}]})
    return reply


def getFile(url):
    try:
        file = requests.get(url, timeout=15)
        if file.status_code == 200:
            return {
                "bytes": BytesIO(file.content),
                "content_type": file.headers["Content-Type"].split(";")[0],
            }
    except Exception as e:
        print("--- FULL ERROR START ---")
        traceback.print_exc()
        print("--- FULL ERROR END ---")
        return False


@gemini_bp.route("/lessons", methods=["POST"])
def microsoft_office_lessons():
    if request.method == "OPTIONS":
        return ("", 204)

    ms_office_course = [{'module': 'Introduction to MS Word',
      'topics': 'What is Word, interface, ribbon, toolbar, opening and saving documents',
      'activity': 'Create and save first document',
      'objective': 'Understand the Microsoft Word environment and basic document '
                   'operations',
      'youtubeVideo': 'j-ZAVHk5SaU'},
     {'module': 'Typing and Editing Text',
      'topics': 'Cursor movement, selecting text, cut, copy, paste',
      'activity': 'Type a school letter',
      'objective': 'Learn how to enter and edit text efficiently',
      'youtubeVideo': 'Uriqg5T8Uzo'},
     {'module': 'Font Formatting',
      'topics': 'Font style, size, color, bold, italic, underline',
      'activity': 'Format a notice',
      'objective': 'Apply text formatting techniques',
      'youtubeVideo': 'Uriqg5T8Uzo'},
     {'module': 'Paragraph Formatting',
      'topics': 'Alignment, indentation, line spacing',
      'activity': 'Format an essay',
      'objective': 'Format paragraphs professionally',
      'youtubeVideo': 'Uriqg5T8Uzo'},
     {'module': 'Bullets and Numbering',
      'topics': 'Lists and multilevel lists',
      'activity': 'Create class rules list',
      'objective': 'Organize information using lists',
      'youtubeVideo': 'Uriqg5T8Uzo'},
     {'module': 'Page Layout',
      'topics': 'Margins, orientation, paper size, columns',
      'activity': 'Design newsletter layout',
      'objective': 'Customize document page setup',
      'youtubeVideo': 'YJjYHRIiDzQ'},
     {'module': 'Insert Features',
      'topics': 'Shapes, icons, symbols, text boxes',
      'activity': 'Create invitation card',
      'objective': 'Insert and manipulate objects in Word',
      'youtubeVideo': '0Y5ai_u5etI'},
     {'module': 'Tables in Word',
      'topics': 'Create tables, merge and split cells',
      'activity': 'Make student marks table',
      'objective': 'Present structured data using tables',
      'youtubeVideo': '0Y5ai_u5etI'},
     {'module': 'Images and WordArt',
      'topics': 'Insert images, WordArt, captions',
      'activity': 'Design event poster',
      'objective': 'Enhance documents visually',
      'youtubeVideo': '0Y5ai_u5etI'},
     {'module': 'Headers and Footers',
      'topics': 'Page numbers, date and time, headers',
      'activity': 'Create report pages',
      'objective': 'Add navigation and identification elements',
      'youtubeVideo': '0Y5ai_u5etI'},
     {'module': 'References Tools',
      'topics': 'Table of contents, citations, footnotes',
      'activity': 'Create mini project report',
      'objective': 'Use academic and professional reference tools',
      'youtubeVideo': 'uELfu0qaIJQ'},
     {'module': 'Mail Merge',
      'topics': 'Letters, labels, envelopes',
      'activity': 'Generate bulk letters',
      'objective': 'Automate repetitive document creation',
      'youtubeVideo': 'mFqCvTOpOL0'},
     {'module': 'Review Tools',
      'topics': 'Spell check, comments, track changes',
      'activity': 'Peer editing exercise',
      'objective': 'Review and collaborate on documents',
      'youtubeVideo': 'vAHYchBIak'},
     {'module': 'Printing and Final Project',
      'topics': 'Print settings, export PDF',
      'activity': 'Create complete formatted document',
      'objective': 'Prepare and finalize professional documents',
      'youtubeVideo': '2MCmnr2L50o'},
     {'module': 'Introduction to Excel',
      'topics': 'Workbook, worksheet, rows, columns, cells',
      'activity': 'Create first workbook',
      'objective': 'Understand Excel interface and spreadsheets',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Data Entry and Editing',
      'topics': 'Enter, edit, delete data, autofill',
      'activity': 'Build student record sheet',
      'objective': 'Manage spreadsheet data efficiently',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'Cell Formatting',
      'topics': 'Number formats, borders, colors',
      'activity': 'Format marksheet',
      'objective': 'Improve spreadsheet appearance and readability',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'Basic Formulas',
      'topics': 'Addition, subtraction, multiplication, division',
      'activity': 'Calculate totals',
      'objective': 'Perform mathematical calculations in Excel',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Functions',
      'topics': 'SUM, AVERAGE, MAX, MIN',
      'activity': 'Analyze student marks',
      'objective': 'Use built-in Excel functions',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Cell References',
      'topics': 'Relative and absolute references',
      'activity': 'Formula copying practice',
      'objective': 'Understand formula referencing',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Sorting and Filtering',
      'topics': 'Sort A-Z, filters',
      'activity': 'Organize class records',
      'objective': 'Organize and search spreadsheet data',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'Excel Tables',
      'topics': 'Create and manage tables',
      'activity': 'Build inventory list',
      'objective': 'Use structured tables for data management',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'IF Function',
      'topics': 'Logical conditions and IF statements',
      'activity': 'Grade calculation system',
      'objective': 'Apply logical decision-making formulas',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Lookup Functions',
      'topics': 'VLOOKUP and XLOOKUP basics',
      'activity': 'Search student data',
      'objective': 'Retrieve data dynamically',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Charts and Graphs',
      'topics': 'Bar charts, pie charts, line charts',
      'activity': 'Create performance charts',
      'objective': 'Visualize data graphically',
      'youtubeVideo': 'Vl0H-qTclOg'},
     {'module': 'Conditional Formatting',
      'topics': 'Highlight rules, duplicate values',
      'activity': 'Highlight failed students',
      'objective': 'Automatically format cells based on conditions',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'Data Validation and Protection',
      'topics': 'Dropdown lists, sheet protection',
      'activity': 'Create controlled entry form',
      'objective': 'Secure and control spreadsheet input',
      'youtubeVideo': 'LgXzzu68j7M'},
     {'module': 'Macros and Final Project',
      'topics': 'Record macros, print worksheets',
      'activity': 'Complete financial worksheet',
      'objective': 'Automate repetitive Excel tasks',
      'youtubeVideo': 'dvbLrwD2SpA'},
     {'module': 'Introduction to PowerPoint',
      'topics': 'Interface, slides, layouts',
      'activity': 'Create first presentation',
      'objective': 'Understand PowerPoint environment',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Creating Slides',
      'topics': 'Add, delete, rearrange slides',
      'activity': 'Build topic presentation',
      'objective': 'Manage presentation slides',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Text Formatting',
      'topics': 'Fonts, alignment, WordArt',
      'activity': 'Format presentation slides',
      'objective': 'Design readable slide text',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Themes and Templates',
      'topics': 'Themes and layouts',
      'activity': 'Apply professional themes',
      'objective': 'Create visually consistent presentations',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Images and Shapes',
      'topics': 'Insert pictures, shapes, icons',
      'activity': 'Create school advert',
      'objective': 'Add visual elements to slides',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'SmartArt Graphics',
      'topics': 'Process diagrams and hierarchy charts',
      'activity': 'Create organization chart',
      'objective': 'Represent information visually',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Tables and Charts',
      'topics': 'Insert tables and charts',
      'activity': 'Present exam statistics',
      'objective': 'Display data in presentations',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Audio and Video',
      'topics': 'Insert media and playback options',
      'activity': 'Add educational video',
      'objective': 'Use multimedia in presentations',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Animations',
      'topics': 'Entrance, emphasis, motion paths',
      'activity': 'Animate slide objects',
      'objective': 'Create engaging slide animations',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Transitions',
      'topics': 'Slide transitions and timing',
      'activity': 'Build smooth slide show',
      'objective': 'Apply professional slide transitions',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Hyperlinks and Action Buttons',
      'topics': 'Interactive navigation tools',
      'activity': 'Create interactive presentation',
      'objective': 'Add interactivity to slides',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Slide Master',
      'topics': 'Global slide customization',
      'activity': 'Customize presentation style',
      'objective': 'Maintain design consistency',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Presenter Tools',
      'topics': 'Presenter view, notes, rehearsal',
      'activity': 'Practice presentation',
      'objective': 'Deliver presentations effectively',
      'youtubeVideo': 'l5Ij7nUy9UQ'},
     {'module': 'Final Presentation Project',
      'topics': 'Export PDF/video and final delivery',
      'activity': 'Student final presentation',
      'objective': 'Create and present a complete project',
      'youtubeVideo': 'l5Ij7nUy9UQ'}]
    data = request.json
    user_message = data.get("message", 1)
    syt_inst = data.get("instructions", "\n")

    if not isinstance(user_message, int) or not 0 <= user_message < len(ms_office_course):
        return jsonify({"status": "error", "message": "Invalid lesson index"}), 400

    model = _resolve_model(data.get("model", DEFAULT_MODEL))
    img = data.get("img_url", False)
    contents = [user_message]
    filledlist = []
    text = ""

    def output(reply_text, chat):
        obj = reply_text
        if obj:
            post = obj
            if old_post:
                listMsg = list(old_post.items())
                lastMsg = listMsg[-1]
            else:
                lastMsg = ["none", {"title": "First Post"}]

            mgyPostFormat = {
                "utubeId": ms_office_course[user_message]["youtubeVideo"],
                "prompt": post["post"],
                "title": post["title"],
                "imgUrl": "android-chrome-192x192.png1776856358198",
                "senderId": "MGY",
                "userkey": "mgy",
                "types": ["textMsg"],
                "chatId": int(time.time()) * 1000,
                "previous_chatId": lastMsg[0],
                "previous_title": lastMsg[1]["title"],
            }
            post_ref.push(mgyPostFormat)
            app_updates.push(mgyPostFormat)
            _send_push_notification(
                post["title"],
                "Tap to read the latest MGY update",
                f"/?post={mgyPostFormat['chatId']}",
            )
            return obj
        return reply_text

    try:
        lesson_system_instruction = LESSON_SYSTEM_INSTRUCTION + "\nAdditional instructions: " + str(syt_inst)

        firebase_init()
        ref = db.reference("history")
        history_data = ref.get()
        post_ref = db.reference("post")
        app_updates = db.reference("courses/212d976ac9663306c70651")
        old_post = post_ref.get()

        history_data = _recent_records(history_data, limit=3)
        old_post = _recent_records(old_post, limit=3)

        lesson_prompt = (
            f"Make today lesson on this module: {ms_office_course[user_message]['module']}, "
            f"it must cover: {ms_office_course[user_message]['topics']}, "
            f"the goal is: {ms_office_course[user_message]['objective']} "
            f"and challage from: {ms_office_course[user_message]['activity']} ."
        )
        lesson_input = _history_to_steps(history_data)
        lesson_input.append(
            {
                "type": "user_input",
                "content": [{"type": "text", "text": lesson_prompt}],
            }
        )

        interaction = client.interactions.create(
            model=model,
            input=lesson_input,
            tools=LESSON_FILE_SEARCH_TOOLS,
            system_instruction=lesson_system_instruction,
        )
        response_text = _interaction_text(interaction)

        if response_text == "MGY" or not response_text:
            return "No update"

        print("plain ans for first chat", response_text)
        final_interaction = client.interactions.create(
            model=model,
            input=f"Format this lesson into JSON: {response_text}",
            response_format=LESSON_RESPONSE_FORMAT,
            system_instruction=LESSON_EXTRACT_INSTRUCTION,
        )
        final_text = _interaction_text(final_interaction)

        if final_text == "MGY" or not final_text:
            return "No update"

        print("ans from final chat", final_text)
        json_data = json.loads(final_text)
        return output(json_data, "extract_interaction")

    except Exception as e:
        return _gemini_error_response(e, "Lesson generation")


@gemini_bp.route("/ask", methods=["POST"])
def ask_gemini():
    if request.method == "OPTIONS":
        return ("", 204)

    try:
        data = request.json
        user_message = data.get("message", "Hello")
        model = _resolve_model(data.get("model", DEFAULT_MODEL))
        img = data.get("img_url", False)
        contents = [user_message]
        filledlist = []
        text = ""

        def chatAi():
            def parse_mgy_json(text, chat):
                try:
                    clean_text = text.replace("```json", "").replace("```", "").strip()
                    data = json.loads(clean_text)
                    return data["updates"]
                except Exception as e:
                    print("--- FULL ERROR START ---")
                    traceback.print_exc()
                    print("--- FULL ERROR END ---")
                    print(f"Failed to parse JSON: {e}")
                    correction = client.interactions.create(
                        model=model,
                        previous_interaction_id=chat.id,
                        input=(
                            "Oooosh! you haven`t follow output system instructions "
                            "which has result in code errors. Please read back with "
                            "care and bring correct format and structure."
                        ),
                        tools=NEWS_TOOLS,
                        system_instruction=NEWS_SYSTEM_INSTRUCTION,
                    )
                    reply_text = _interaction_text(correction)
                    return output(reply_text, correction)

            def output(reply_text, chat):
                obj = reply_text
                if obj:
                    post = obj
                    if old_post:
                        listMsg = list(old_post.items())
                        lastMsg = listMsg[-1]
                    else:
                        lastMsg = ["none", {"title": "First Post"}]

                    if post["urgency"] == "Low" or post["title"] == "MGY" or post["source"] == "MGY":
                        return "No update"

                    mgyPostFormat = {
                        "imageUrl": post["imageUrl"],
                        "prompt": post["post"],
                        "title": post["title"],
                        "imgUrl": "android-chrome-192x192.png1776856358198",
                        "senderId": "MGY",
                        "userkey": "mgy",
                        "types": ["imageMsg", "textMsg"],
                        "chatId": int(time.time()) * 1000,
                        "category": post["category"],
                        "urgency": post["urgency"],
                        "source": post["source"],
                        "previous_chatId": lastMsg[0],
                        "previous_title": lastMsg[1]["title"],
                    }
                    post_ref.push(mgyPostFormat)
                    app_updates.push(mgyPostFormat)
                    _send_push_notification(
                        post["title"],
                        "Tap to read the latest MGY update",
                        f"/?post={mgyPostFormat['chatId']}",
                    )
                    return obj
                return reply_text

            firebase_init()
            ref = db.reference("history")
            history_data = ref.get()
            post_ref = db.reference("post")
            app_updates = db.reference("mgyPosts")
            old_post = post_ref.get()

            history_data = _recent_records(history_data, limit=3)
            old_post = _recent_records(old_post, limit=3)

            news_input = _history_to_steps(history_data)
            recent_news = _fetch_recent_news_items(days=7, max_items=15)
            news_request = (
                f"Request: {user_message}\n"
                f"Current UTC date: {datetime.now(timezone.utc).date().isoformat()}\n"
                "Recent Malawi education-news RSS articles (use these as the only current-news evidence):\n"
                + json.dumps(recent_news, ensure_ascii=False)
                + "\nAlready published MGY posts (avoid duplicates):\n"
                + json.dumps(old_post, ensure_ascii=False)
            )
            news_input.append(
                {
                    "type": "user_input",
                    "content": [{"type": "text", "text": news_request}],
                }
            )

            interaction = client.interactions.create(
                model=model,
                input=news_input,
                tools=NEWS_TOOLS,
                system_instruction=NEWS_SYSTEM_INSTRUCTION,
            )
            response_text = _interaction_text(interaction)

            if response_text == "MGY" or not response_text:
                return "No update"

            print("plain ans for first chat", response_text)
            extract_interaction = client.interactions.create(
                model=model,
                input=f"Format this news into JSON: {response_text}",
                response_format=NEWS_RESPONSE_FORMAT,
                system_instruction=NEWS_EXTRACT_INSTRUCTION,
            )
            final_text = _interaction_text(extract_interaction)

            if final_text == "MGY" or not final_text:
                return "No update"

            print("ans from final chat", final_text)
            json_data = json.loads(final_text)
            return output(json_data, "extract_interaction")

        def generate():
            nonlocal text
            stream = client.interactions.create(
                model=model,
                input=_contents_to_interaction_input(contents),
                tools=NEWS_TOOLS,
                system_instruction=NEWS_SYSTEM_INSTRUCTION,
                stream=True,
            )
            for event in stream:
                if getattr(event, "event_type", None) == "step.delta":
                    delta_text = getattr(getattr(event, "delta", None), "text", None)
                    if delta_text:
                        filledlist.append(delta_text)
                        text += delta_text

        if img:
            file = getFile(img)
            if not file:
                return jsonify({"status": "error", "message": img + " Not found."}), 500
            img = Image.open(file["bytes"])
            contents.insert(0, img)

        return jsonify({"status": "success", "reply": chatAi()})

    except Exception as e:
        return _gemini_error_response(e, "MGY news generation")


@gemini_bp.route("/upload", methods=["POST"])
def file_store_upload():
    try:
        data = request.json
        file_name = data.get("name", "unnamed_file")
        url = data.get("url", False)

        if not url:
            return jsonify({"status": "error", "message": "No URL provided"}), 400

        file_content = getFile(url)
        if not file_content:
            return jsonify({"status": "error", "message": "Failed to download file"}), 400

        file_search_store_name = "fileSearchStores/mgy-library-1nqnlcnpgnhl"
        operation = client.file_search_stores.upload_to_file_search_store(
            file=file_content["bytes"],
            file_search_store_name=file_search_store_name,
            config={
                "display_name": file_name,
                "mime_type": file_content["content_type"],
            },
        )
        print(f"STORE FULL NAME: {operation.name}")

        return jsonify(
            {
                "status": "success",
                "message": "File upload started. It will be available in the library shortly.",
                "store_name": file_search_store_name,
            }
        )

    except Exception as e:
        return _gemini_error_response(e, "Gemini file upload")

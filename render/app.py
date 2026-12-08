import os
import shelve
from functions.sms import send_sms, get_messages
from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
from google import genai
from google.genai import types
from PIL import Image
import markdown2
import requests
from pydantic import BaseModel, Field
from typing import List
from io import BytesIO
import json
import time
import traceback
import firebase_admin
from firebase_admin import auth, credentials, db, messaging
from gemini_functions import *


app = Flask(__name__)
CORS(app, origins=['https://mgy265.netlify.app', 'https://isaac1-gic.github.io', 'https://mgy.web.app', 'https://api.textbee.dev'])
app.register_blueprint(gemini_bp)


def load(store_id):
    with shelve.open('my_files') as shelf:
        val = shelf.get(store_id, None)
        return val

def save(store_id, data):
    with shelve.open('my_files') as shelf:
        shelf[store_id] = data

@app.route('/sms/webhook', methods=['POST'])
def sms_webhook():
    data = request.json
    message = data.get('message')
    sender = data.get('sender')
    if ('@GIC' in message or '@gic' in message) and (not '@PC' in message):
        chat = load(sender) or []
        if len(chat) > 20:
            chat = chat[-20:]
        print(chat)
        response = '@GIC_₳↟:\n'
        response += feedback(message, chat)
        response += '\n©MGY2026'
        save(sender, chat)
        send_sms(sender, response)
    return (jsonify({'status': 'success'}), 200)


def send_push_notification(title, body, url='/'):
    try:
        message = messaging.Message(data={'title': title, 'body': body, 'url': url}, topic='all_users')
        response = messaging.send(message)
        print('Push sent:', response)
    except Exception as e:
        print('Push failed:', e)

    
@app.route('/login', methods=['POST'])
def login():
    data = request.json
    username = data.get('username')
    password = data.get('password')
    old = data.get('old')
    if not username or not password:
        return (jsonify({'error': 'Missing username or password'}), 400)
    mapping = {'.': 'mgyDOT', '#': 'mgyHASH', '$': 'mgyCASH', '[': 'mgyOBR', ']': 'mgyCBR'}
    table = str.maketrans(mapping)
    sanitized_uid = username.translate(table)
    uid = f'user_{sanitized_uid[::-1]}'
    firebase_init()
    ref = db.reference('lock/' + uid)
    user_data = ref.get()
    if old:
        is_valid = user_data == password
    else:
        if user_data is None:
            ref.set(password)
            is_valid = True
        else:
            return jsonify({'error': 'Username already taken'}), 400
    if is_valid:
        try:
            custom_token = auth.create_custom_token(uid)
            token_str = custom_token.decode('utf-8') if isinstance(custom_token, bytes) else custom_token
            return (jsonify({'token': token_str}), 200)
        except Exception as e:
            print('--- FULL ERROR START ---')
            traceback.print_exc()
            print('--- FULL ERROR END ---')
            return (jsonify({'error': str(e)}), 500)
    else:
        return (jsonify({'error': 'Invalid credentials'}), 401)
        
@app.route('/get_course_application_data', methods=['POST'])
def get_application_form_data():
     data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            'status': 'error',
            'message': 'Invalid JSON data.'
        }), 400

    application_type = data.get("applicationType")
    course_id = data.get("course_id")
    access_key = data.get("access_key")
    applications_type = ["course_application"]
    applications_id  = ["MGY_PY0"]
    access_keys  = ["MGY_course_application_mgy"]

  
    if not access_key or access_key not in access_keys or not application_type or application_type not in applications_type or not course_id or course_id not in applications_id:
        return jsonify({
            'status': 'error',
            'message': 'Missing application type, course ID, or application ID.'
        }), 400

    try:
        firebase_init()

        appl_ref = db.reference(
            f"{application_type}/{course_id}"
        )

        db_data = appl_ref.get()

        return jsonify({
            'status': 'success',
            'reply': db_data
        }), 200

    except Exception as e:
        traceback.print_exc()

        return jsonify({
            'status': 'error',
            'message': 'Failed to get application  data.'
        }), 500
    
@app.route('/course-application', methods=['POST'])
def course_application():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            'status': 'error',
            'message': 'Invalid JSON data.'
        }), 400

    application_type = data.get("applicationType")
    course = data.get("course")
    application_id = data.get("applicationId")
    applications_type = ["course_application"]
    applications_id  = ["MGY_PY0"]

  
    if not application_type or not isinstance(course, dict) or not course.get("id") or not application_id or application_type not in applications_type or course.get("id") not in applications_id:
        return jsonify({
            'status': 'error',
            'message': 'Missing application type, course ID, or application ID.'
        }), 400

    try:
        firebase_init()

        appl_ref = db.reference(
            f"{application_type}/{course['id']}/{application_id}"
        )

        appl_ref.set(data)

        return jsonify({
            'status': 'success',
            'reply': 'Application received.'
        }), 200

    except Exception as e:
        traceback.print_exc()

        return jsonify({
            'status': 'error',
            'message': 'Failed to submit application.'
        }), 500

@app.route('/course-application.html')
def get_application_form():
    return render_template(
        'course-application.html',
        courseId=request.args.get('courseId'),
        course=request.args.get('course')
    )
    
@app.route('/update/<id>')
def show_update(id):
    firebase_init()
    if not id:
        raise Exception('Post not found')
    if id == 'home':
        post_ref = db.reference('post')
        updates = post_ref.get()
        update = list(updates.values())[-1]
    else:
        post_ref = db.reference('post/' + id)
        update = post_ref.get()
        print(update)
    html_content = markdown2.markdown(update['prompt'], extras=['fenced-code-blocks', 'tables'])
    update['post'] = html_content
    return render_template('updates.html', update=update)

@app.route('/robots.txt')
def robots():
    return 'User-agent: *\nAllow: /'


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)

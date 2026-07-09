import requests, os
from dotenv import load_dotenv

load_dotenv()

BASE_URL = 'https://api.textbee.dev/api/v1'
API_KEY = os.environ.get("TEXTBEE_API_KEY")
DEVICE_ID = os.environ.get("TEXTBEE_DEVICE_ID")
BATCH_ID = '6a4d9eb39317f40a16642f89'


HEADERS = {
    "x-api-key": API_KEY,
    "Content-Type": "application/json"
}


def send_sms(phone: str, message: str):
    url = f"{BASE_URL}/gateway/devices/{DEVICE_ID}/send-sms"

    payload = {
        "recipients": [phone],
        "message": message
    }

    response = requests.post(url, json=payload, headers=HEADERS)
    response.raise_for_status()
    return response.json()


def get_messages(page: int = 1, limit: int = 20):
    url = f"{BASE_URL}/gateway/devices/{DEVICE_ID}/get-received-sms"
    params = {
        "page": page,
        "limit": limit
    }

    response = requests.get(url, headers=HEADERS, params=params)
    response.raise_for_status()
    return response.json()


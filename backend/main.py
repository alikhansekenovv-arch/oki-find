import base64
import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

app = FastAPI()
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
MODEL = os.environ["GEMINI_MODEL"]


class CheckRequest(BaseModel):
    task: str = Field(max_length=200)
    image: str = Field(max_length=2_000_000)


class CheckResult(BaseModel):
    correct: bool
    object: str
    feedback: str


PROMPT = """You check answers in a language learning game.
The player heard this task: "{task}"
Look at the main object in the photo and decide if it fits the task.
Accept any reasonable answer. If the photo is too dark or no object
is clear, set correct to false and ask for a clearer photo.

object: the object's name in English, 1-3 words.
feedback: one short, friendly sentence in simple English (A2 level)
that uses the object's name and explains why it fits or not."""


@app.post("/api/check", response_model=CheckResult)
def check(data: CheckRequest):
    try:
        image_bytes = base64.b64decode(data.image.split(",")[-1], validate=True)
    except ValueError:
        raise HTTPException(status_code=400, detail="Bad image")

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
                PROMPT.format(task=data.task),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=CheckResult,
            ),
        )
        return CheckResult.model_validate_json(response.text or "")
    except Exception as error:
        print("Gemini error:", error)
        raise HTTPException(status_code=502, detail="AI check failed")
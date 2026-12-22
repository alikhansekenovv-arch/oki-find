import base64
import os
import secrets

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text

load_dotenv()

app = FastAPI()
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
MODEL = os.environ["GEMINI_MODEL"]

# На компьютере база это файл SQLite, на хостинге PostgreSQL
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///oki.db")
for prefix in ("postgresql://", "postgres://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = DATABASE_URL.replace(prefix, "postgresql+pg8000://", 1)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)

with engine.begin() as db:
    db.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                score INTEGER NOT NULL,
                seconds INTEGER NOT NULL,
                parent_id TEXT REFERENCES games(id),
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
    )


class CheckRequest(BaseModel):
    task: str = Field(max_length=200)
    image: str = Field(max_length=2_000_000)
    used: list[str] = Field(default=[], max_length=10)


class CheckResult(BaseModel):
    correct: bool
    object: str
    feedback: str


class GameIn(BaseModel):
    score: int = Field(ge=0, le=5)
    seconds: int = Field(ge=0, le=86400)
    parent_id: str | None = None


class NameIn(BaseModel):
    name: str = Field(min_length=1, max_length=30)


PROMPT = """You check answers in a language learning game.
The player heard this task: "{task}"
Look at the main object in the photo and decide if it fits the task.
Accept any reasonable answer. If the photo is too dark or no object
is clear, set correct to false and ask for a clearer photo.
Objects already used in this game: {used}.
If the main object is the same kind of thing as a used one, set correct
to false and ask the player to find something different.

object: the object's name in English, 1-3 words.
feedback: one short, friendly sentence in simple English (A2 level)
that uses the object's name and explains why it fits or not."""


@app.post("/api/check", response_model=CheckResult)
def check(data: CheckRequest):
    try:
        image_bytes = base64.b64decode(data.image.split(",")[-1], validate=True)
    except ValueError:
        raise HTTPException(status_code=400, detail="Bad image")

    used = ", ".join(data.used) or "none"
    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
                PROMPT.format(task=data.task, used=used),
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


@app.post("/api/games")
def create_game(data: GameIn):
    game_id = secrets.token_urlsafe(6)
    with engine.begin() as db:
        db.execute(
            text(
                "INSERT INTO games (id, score, seconds, parent_id) "
                "VALUES (:id, :score, :seconds, :parent_id)"
            ),
            {"id": game_id, **data.model_dump()},
        )
    return {"id": game_id}


@app.patch("/api/games/{game_id}")
def set_name(game_id: str, data: NameIn):
    with engine.begin() as db:
        result = db.execute(
            text("UPDATE games SET name = :name WHERE id = :id"),
            {"name": data.name, "id": game_id},
        )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Game not found")
    return {"ok": True}


@app.get("/api/games/{game_id}")
def get_game(game_id: str):
    with engine.connect() as db:
        row = db.execute(
            text("SELECT name, score, seconds FROM games WHERE id = :id"),
            {"id": game_id},
        ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Game not found")
    return dict(row)


# Готовый сайт. В Docker он лежит в папке static, при разработке её нет
if os.path.isdir("static"):
    app.mount("/", StaticFiles(directory="static", html=True), name="site")
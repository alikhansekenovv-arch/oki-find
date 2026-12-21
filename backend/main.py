from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()


class CheckRequest(BaseModel):
    task: str
    image: str


@app.post("/api/check")
def check(data: CheckRequest):
    # Пока ответ ненастоящий, ИИ подключим следующим шагом
    return {
        "correct": True,
        "object": "mug",
        "feedback": f"Test answer for: {data.task}",
    }

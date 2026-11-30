# app/main.py
from fastapi import FastAPI

app = FastAPI(title="ProjectElumia API")

@app.get("/health")
def health_check():
    return {"status": "ok"}
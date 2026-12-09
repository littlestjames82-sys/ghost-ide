#!/usr/bin/env python3
"""{{name}} - ask the local model a question.

Needs a llama.cpp server on 127.0.0.1:8080 (GhostIDE's
desktop model, or any llama-server):
    python3 gguf_tool.py "your question"
"""
import json
import sys
import urllib.request

URL = "http://127.0.0.1:8080/v1/chat/completions"


def ask(prompt):
    body = json.dumps({
        "model": "local",
        "messages": [
            {"role": "system",
             "content": "You are helpful and brief."},
            {"role": "user", "content": prompt},
        ],
        "max_tokens": 512,
    }).encode()
    req = urllib.request.Request(
        URL, data=body,
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = json.load(r)
    return data["choices"][0]["message"]["content"]


if __name__ == "__main__":
    q = " ".join(sys.argv[1:]) or "Say hello in one line."
    print(ask(q))

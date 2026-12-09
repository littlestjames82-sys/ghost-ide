import os
import sys

sys.path.insert(
    0, os.path.join(os.path.dirname(__file__), ".."))

from {{pkg}}.core import greet


def test_greet():
    assert greet("ghost") == "hello, ghost"


def test_greet_empty():
    assert greet("") == "hello, "

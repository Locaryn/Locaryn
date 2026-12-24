import json
import subprocess
import sys

from todo import ListeTaches


def test_liste(tmp_path):
    f = tmp_path / "t.json"
    l = ListeTaches(f)
    l.ajouter("lait")
    l.ajouter("pain")
    l.terminer("lait")
    assert l.restantes() == ["pain"]
    assert ListeTaches(f).restantes() == ["pain"], "persistance"


def test_cli(tmp_path):
    f = tmp_path / "t.json"
    run = lambda *a: subprocess.run([sys.executable, "todo.py", "--fichier", str(f), *a],
                                    capture_output=True, text=True, check=True).stdout
    run("add", "courses")
    run("add", "sport")
    run("done", "courses")
    assert run("list").split() == ["sport"]
    assert json.loads(f.read_text())

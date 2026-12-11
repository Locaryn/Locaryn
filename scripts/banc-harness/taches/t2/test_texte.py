from texte import slugify


def test_simple():
    assert slugify("Bonjour le monde") == "bonjour-le-monde"


def test_accents_et_ponctuation():
    assert slugify("Été à Paris : 3 idées !") == "ete-a-paris-3-idees"


def test_espaces_multiples():
    assert slugify("  Trop   d'espaces  ") == "trop-d-espaces"


def test_vide():
    assert slugify("!!!") == ""

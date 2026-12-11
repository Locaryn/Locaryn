from calc import mediane, moyenne


def test_moyenne():
    assert moyenne([2, 4, 6]) == 4


def test_mediane_impaire():
    assert mediane([3, 1, 2]) == 2


def test_mediane_paire():
    assert mediane([1, 2, 3, 4]) == 2.5

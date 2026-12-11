from boutique.facture import ligne
from boutique.panier import total_panier
from boutique.prix import prix_ttc


def test_prix_taux_defaut():
    assert prix_ttc(10) == 12.0


def test_prix_taux_reduit():
    assert prix_ttc(10, taux=0.055) == 10.55


def test_panier():
    assert total_panier([(10, 2), (5, 1)]) == 30.0


def test_facture():
    assert ligne("Livre", 10) == "Livre : 12.00 €"


def test_ancien_nom_retire():
    import boutique.prix as p
    assert not hasattr(p, "calc_ttc")

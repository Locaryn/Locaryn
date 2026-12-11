from boutique.prix import calc_ttc


def total_panier(articles):
    """articles : liste de (prix_ht, quantité)."""
    return round(sum(calc_ttc(p) * q for p, q in articles), 2)

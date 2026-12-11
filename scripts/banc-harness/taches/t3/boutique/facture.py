from boutique.prix import calc_ttc


def ligne(libelle, ht):
    return f"{libelle} : {calc_ttc(ht):.2f} €"

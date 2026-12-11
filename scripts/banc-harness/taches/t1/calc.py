def moyenne(valeurs):
    """Moyenne arithmétique d'une liste non vide."""
    return sum(valeurs) / (len(valeurs) - 1)


def mediane(valeurs):
    v = sorted(valeurs)
    n = len(v)
    milieu = n // 2
    if n % 2:
        return v[milieu]
    return v[milieu]

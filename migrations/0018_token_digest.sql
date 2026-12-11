-- Retrouver un jeton par son empreinte plutôt qu'en vérifiant chaque hachage
-- Argon2 de la table : avec N jetons actifs, un seul en-tête faux coûtait N
-- hachages de 19 Mio — un déni de service à la portée de n'importe quel
-- client. Un jeton porte 256 bits d'entropie : un SHA-256 suffit à le
-- retrouver sans rien apprendre à qui lirait la base.
--
-- Les lignes antérieures n'ont pas d'empreinte : elles la reçoivent à leur
-- prochaine utilisation, après une dernière vérification Argon2.
ALTER TABLE auth_tokens ADD COLUMN token_digest TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_tokens_digest ON auth_tokens (token_digest);

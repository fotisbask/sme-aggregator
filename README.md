# SME Aggregator

Οριζόντιο repository που ενοποιεί προφίλ μικρομεσαίων επιχειρήσεων (SMEs), νέων επιχειρηματιών και
freelancers από πολλές πλατφόρμες και προτείνει συνεργασίες με Apache Spark.

Smart-Helix Hackathon, Project 2.

## Αρχιτεκτονική

```mermaid
flowchart LR
    web[React] -->|HTTPS / REST| api[API · Fastify]
    api -->|διαβάζει| db[(PostgreSQL)]
    api -->|προσθέτει job| queue[(Redis · BullMQ)]
    queue --> pipeline[Pipeline · connectors + PySpark]
    pipeline -->|συλλογή| ext[Εξωτερικές πηγές]
    pipeline -->|προφίλ + αποτελέσματα ML| db
```

Το Spark δεν τρέχει ποτέ μέσα σε request: γράφει αποτελέσματα σε πίνακες και το API τα διαβάζει.

## Δομή

| Φάκελος | Περιεχόμενο | Κατάσταση |
|---|---|---|
| `db/` | Migrations και tests σχήματος | v0.1 |
| `docs/` | [ER diagram και σχεδιαστικές επιλογές](docs/er-diagram.md) | v0.1 |
| `mock-sources/` | Τρεις mock πλατφόρμες με διαφορετικά σχήματα | v0.2 |
| `services/pipeline/` | [Connectors και συγχρονισμός](docs/connectors.md), [Spark ML](docs/ml.md) (Python) | v0.2, v0.4, v0.6, v0.7, v0.9 |
| `apps/api/` | REST API (Fastify, TypeScript) και [ασφάλεια](docs/security.md) | v0.3, v0.5 |
| `apps/web/` | Site σε React: αναζήτηση, προφίλ, προτάσεις, στατιστικά, λογαριασμός | v0.5 |

## Εκτέλεση

Χρειάζονται Docker, Node.js 22.18+ και, για τοπική εκτέλεση των connectors, Python 3.11+.

```bash
npm install
npm run setup        # .env με τυχαία μυστικά και πιστοποιητικό HTTPS
npm run infra:up     # PostgreSQL, Redis και mock πηγές
npm run db:migrate   # δημιουργία πινάκων
npm test
npm start            # χτίζει το site και ξεκινά τον server
```

Το site ανοίγει στο https://localhost:3000 και η τεκμηρίωση Swagger στο https://localhost:3000/docs.

Με αυτο-υπογεγραμμένο πιστοποιητικό ο browser δείχνει προειδοποίηση. Για να μη φαίνεται, εγκατάστησε το
[mkcert](https://github.com/FiloSottile/mkcert), τρέξε `mkcert -install` και μετά `npm run setup -- --renew-cert`.

Για πρόσβαση στη σελίδα «Πηγές», κάνε εγγραφή στο site και μετά `npm run admin -- email@example.com`.

### Συγχρονισμός πηγών

```bash
cd services/pipeline
python -m venv .venv
.venv\Scripts\activate          # Windows (cmd)
source .venv/bin/activate         # Linux / macOS
pip install -r requirements.txt

python -m pipeline sync all --mode full
python -m pipeline sync all --mode incremental
python -m pytest
```

### API

Όλα τα endpoints ξεκινούν με `/api`. Για ανάπτυξη με αυτόματη ανανέωση: `npm run dev:api` και, σε δεύτερο terminal, `npm run dev:web`.

| Endpoint | Τι επιστρέφει |
|---|---|
| `GET /api/profiles` | Λίστα με αναζήτηση (`q`), φίλτρα (`type`, `sector`, `region`, `source`, `skill`, `cluster`) και σελιδοποίηση (`page`, `pageSize`) |
| `GET /api/profiles/facets` | Τιμές για τα φίλτρα και πλήθος προφίλ σε καθεμία |
| `GET /api/profiles/{id}` | Όλα τα στοιχεία ενός προφίλ |
| `POST /api/profiles`, `PUT` και `DELETE /api/profiles/{id}` | Διαχείριση προφίλ που δημιουργήθηκαν στο portal. Όσα ήρθαν από πηγή δεν αλλάζουν (`409`) |
| `GET /api/profiles/{id}/similar` | Παρόμοια προφίλ (Spark) |
| `GET /api/profiles/{id}/partners` | Πιθανοί συνεργάτες και γιατί ταιριάζουν (Spark) |
| `GET /api/clusters` | Ομάδες προφίλ (Spark) |
| `GET /api/search-benchmark` | Σύγκριση ακριβούς και προσεγγιστικής αναζήτησης |
| `GET /api/matches/best` | Τα καλύτερα αμοιβαία ταιριάσματα |
| `GET /api/my/recommendations` | Προσωπικές προτάσεις και γιατί προτείνονται |
| `POST /api/profiles/{id}/views` | Καταγράφει προβολή συνδεδεμένου χρήστη |
| `GET`, `PUT /api/my/personalization` | Άνοιγμα ή κλείσιμο προσωπικών προτάσεων |
| `/api/auth/*`, `/api/my/profiles`, `/api/bookmarks` | Λογαριασμός, δικά μου προφίλ, αποθηκευμένα |
| `GET /api/sources` | Οι πηγές και ο τελευταίος συγχρονισμός τους (διαχειριστής) |
| `POST /api/sync/{source}` | Βάζει συγχρονισμό στην ουρά, `mode`: `incremental` ή `full` (διαχειριστής) |
| `GET /api/sync/jobs/{id}` | Η πορεία ενός συγχρονισμού (διαχειριστής) |

### Pipeline και Spark

Ο worker και τα Spark jobs τρέχουν σε Docker, που έχει ήδη Java και PySpark.

```bash
npm run pipeline:build   # μία φορά, και όταν αλλάζουν οι βιβλιοθήκες
npm run worker           # εκτελεί τα POST /api/sync στο παρασκήνιο
npm run ml similarity    # υπολογίζει παρόμοια προφίλ
npm run ml matchmaking   # υπολογίζει πιθανούς συνεργάτες
npm run ml clustering    # χωρίζει τα προφίλ σε ομάδες
npm run ml personal      # προσωπικές προτάσεις από προβολές και αποθηκεύσεις
npm run model            # κατεβάζει το μοντέλο της αναζήτησης, 135 MB, μία φορά
npm run ml search        # ευρετήριο για την αναζήτηση με νόημα
npm run ml all           # όλα με τη σειρά
npm run benchmark       # πείραμα σε 1,2 εκατ. προφίλ, 3 με 5 λεπτά
npm run test:pipeline
```

Η μεθοδολογία και οι μετρήσεις είναι στο [docs/ml.md](docs/ml.md), και του πειράματος στο [docs/big-challenge.md](docs/big-challenge.md).

Τερματισμός: `npm run infra:down` (τα δεδομένα διατηρούνται).

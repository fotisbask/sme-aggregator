# SME Aggregator

Οριζόντιο repository που ενοποιεί προφίλ μικρομεσαίων επιχειρήσεων (SMEs), νέων επιχειρηματιών και
freelancers από πολλές πλατφόρμες και προτείνει συνεργασίες με Apache Spark.

Smart-Helix Hackathon, Project 2.

## Αρχιτεκτονική

```mermaid
flowchart LR
    web[React] -->|REST| api[API · Fastify]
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
| `services/pipeline/` | [Connectors και συγχρονισμός](docs/connectors.md), [Spark ML](docs/ml.md) (Python) | v0.2, v0.4 |
| `apps/api/` | REST API (Fastify, TypeScript) | v0.3 |
| `apps/web/` | React front-end | v0.5 |

## Εκτέλεση

Χρειάζονται Docker, Node.js 22.18+ και Python 3.11+.

```bash
cp .env.example .env
npm install
npm run infra:up     # PostgreSQL, Redis και mock πηγές
npm run db:migrate   # δημιουργία πινάκων
npm test
```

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

```bash
npm run api
```

Τρέχει στο http://127.0.0.1:3000 και η τεκμηρίωση Swagger είναι στο http://127.0.0.1:3000/docs.

| Endpoint | Τι επιστρέφει |
|---|---|
| `GET /profiles` | Λίστα με αναζήτηση (`q`), φίλτρα (`type`, `sector`, `region`, `source`, `skill`) και σελιδοποίηση (`page`, `pageSize`) |
| `GET /profiles/facets` | Τιμές για τα φίλτρα και πλήθος προφίλ σε καθεμία |
| `GET /profiles/{id}` | Όλα τα στοιχεία ενός προφίλ |
| `POST /profiles`, `PUT` και `DELETE /profiles/{id}` | Διαχείριση προφίλ που δημιουργήθηκαν στο portal. Όσα ήρθαν από πηγή δεν αλλάζουν (`409`) |
| `GET /profiles/{id}/similar` | Παρόμοια προφίλ (Spark) |
| `GET /profiles/{id}/partners` | Πιθανοί συνεργάτες και γιατί ταιριάζουν (Spark) |
| `GET /clusters` | Ομάδες προφίλ (Spark) |
| `GET /sources` | Οι πηγές και ο τελευταίος συγχρονισμός τους |
| `POST /sync/{source}` | Βάζει συγχρονισμό στην ουρά (`mode`: `incremental` ή `full`) |
| `GET /sync/jobs/{id}` | Η πορεία ενός συγχρονισμού |

### Pipeline και Spark

Ο worker και τα Spark jobs τρέχουν σε Docker, που έχει ήδη Java και PySpark.

```bash
npm run pipeline:build   # μία φορά, και όταν αλλάζουν οι βιβλιοθήκες
npm run worker           # εκτελεί τα POST /sync στο παρασκήνιο
npm run ml similarity    # υπολογίζει παρόμοια προφίλ
npm run ml matchmaking   # υπολογίζει πιθανούς συνεργάτες
npm run test:pipeline
```

Η μεθοδολογία και οι μετρήσεις είναι στο [docs/ml.md](docs/ml.md).

Τερματισμός: `npm run infra:down` (τα δεδομένα διατηρούνται).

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
| `services/pipeline/` | Connectors, worker, Spark jobs (Python) | v0.2, v0.4 |
| `apps/api/` | REST API (Fastify, TypeScript) | v0.3 |
| `apps/web/` | React front-end | v0.5 |

## Εκτέλεση

Χρειάζονται Docker και Node.js 22 ή νεότερο.

```bash
cp .env.example .env
npm install
npm run infra:up     # PostgreSQL και Redis
npm run db:migrate   # δημιουργία πινάκων
npm test
```

Τερματισμός: `npm run infra:down` (τα δεδομένα διατηρούνται).

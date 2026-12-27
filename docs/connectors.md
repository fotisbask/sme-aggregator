# Πηγές, connectors και συγχρονισμός

## Πηγές

Οι τρεις πλατφόρμες είναι τεκμηριωμένα mock APIs με συνθετικά δεδομένα (`mock-sources/`). Κάθε μία έχει
διαφορετικό σχήμα, μορφή ημερομηνίας και τρόπο σελιδοποίησης, ώστε ο κάθε connector να πρέπει να τα
μετατρέψει στο κοινό σχήμα.

| Πηγή | Τύπος προφίλ | Endpoint | Μορφή | Σελιδοποίηση | Ημερομηνία | Incremental |
|---|---|---|---|---|---|---|
| SME Hub | `sme` | `/smehub/api/v2/companies` | JSON | `page`, `page_size` | ISO 8601 | `updated_since` |
| StartupNest | `young_entrepreneur` | `/startupnest/v1/startups` | JSON, εμφωλευμένο | cursor | Unix epoch | `updated_after` |
| FreelanceMarket | `freelancer` | `/freelancemarket/exports/freelancers.csv` | CSV export | καμία | `dd/mm/yyyy` | όχι |

Τα δεδομένα παράγονται με `python mock-sources/generate.py --seed 42` (400 SMEs, 200 startups, 500 freelancers).
Λίγες εγγραφές είναι σκόπιμα ελλιπείς (κενό όνομα ή ID, χωρίς link) για να ελέγχεται το validation.
Το `python mock-sources/mutate.py` προσομοιώνει αλλαγές: τροποποιεί, προσθέτει και διαγράφει προφίλ.

## Αντιστοίχιση πεδίων

| Κοινό σχήμα | SME Hub | StartupNest | FreelanceMarket |
|---|---|---|---|
| `external_id` | `company_id` | `id` | `freelancer_ref` |
| `name` | `legal_name` | `startup.name` | `display_name` |
| `description` | `about` | `startup.pitch` | `bio` |
| `sector` | `industry` | `startup.domain` | `primary_category` |
| `region` | από `city` | από `location.city` | από `location` |
| `services` | `offerings` | `products` | `services` (με `\|`) |
| `skills_offered` | `capabilities` | `team_strengths` (με κόμμα) | `skills` (με `\|`) |
| `skills_needed` | `looking_for` | `seeking[].role` | `looking_for` |
| `profile_url` | κατασκευάζεται από το ID | `public_links.profile` | `profile_link` |
| `source_updated_at` | `last_modified` | `updated` | `updated_on` |

Ό,τι ειδικό έχει μια πηγή και δεν ανήκει στο κοινό σχήμα (στάδιο startup, ωριαία χρέωση κ.λπ.) μπαίνει στο `attributes`.

## Κανονικοποίηση

Η ίδια δεξιότητα γράφεται διαφορετικά σε κάθε πλατφόρμα (`Web Dev`, `Frontend`, `web development`). Το
`normalize.py` τις φέρνει σε ενιαίο λεξιλόγιο, γιατί αλλιώς το matchmaking δεν θα έβρισκε ότι ταιριάζουν.
Με τον ίδιο τρόπο ενοποιούνται κλάδοι (14), περιοχές (από την πόλη) και γλώσσες (κωδικοί ISO).
Άγνωστες τιμές κρατιούνται σε πεζά, δεν πετιούνται.

## Συγχρονισμός (ETL)

```mermaid
flowchart LR
    E[Extract<br/>connector.extract] --> T[Transform<br/>connector.transform + validate]
    T -->|έγκυρο| L[Load<br/>upsert σε profiles]
    T -->|άκυρο| R[rejected]
    L --> S[sync_runs]
```

| | Full | Incremental |
|---|---|---|
| Τι ζητά από την πηγή | Όλα τα προφίλ | Όσα άλλαξαν μετά το τελευταίο watermark |
| Προφίλ που χάθηκαν από την πηγή | Γίνονται `is_active = false` | Δεν αγγίζονται |
| Πηγή χωρίς incremental (CSV) | Όλα | Όλα, αλλά δεν απενεργοποιεί τίποτα |

- **Αποφυγή διπλοεγγραφών:** upsert στο κλειδί `(source_id, external_id)`. Ο ίδιος συγχρονισμός μπορεί να τρέξει όσες φορές θέλουμε.
- **Τι άλλαξε:** συγκρίνεται το `content_hash` του περιεχομένου. Αν είναι ίδιο, η εγγραφή μετράει ως `unchanged` και δεν γράφεται.
- **Watermark:** η μεγαλύτερη `source_updated_at` κάθε επιτυχημένου συγχρονισμού. Από εκεί ξεκινά ο επόμενος incremental.
- **Ατομικότητα:** όλη η φόρτωση γίνεται σε μία transaction. Αν η πηγή πέσει στη μέση, δεν μένουν μισά δεδομένα και το run καταγράφεται ως `failed`.
- **Προστασία:** ένα full sync που δεν επιστρέφει κανένα έγκυρο προφίλ δεν απενεργοποιεί τίποτα.
- **Όρια API:** σε `429` ή `5xx` ο connector ξαναδοκιμάζει έως 5 φορές, σεβόμενος το `Retry-After` ή με εκθετική αναμονή. Δοκιμάζεται με `python server.py --fail-rate 0.3`.

## Ουρά εργασιών

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant R as Redis (ουρά etl)
    participant W as Worker (Python)
    participant D as PostgreSQL
    C->>A: POST /sync/smehub
    A->>R: νέα εργασία
    A-->>C: 202 + jobId
    W->>R: παίρνει την εργασία
    W->>D: extract, transform, load
    W->>R: αποτέλεσμα
    C->>A: GET /sync/jobs/{id}
    A-->>C: completed + πλήθη
```

- **Γιατί ουρά:** ο συγχρονισμός μπορεί να διαρκέσει. Το API απαντά αμέσως με `202 Accepted` και η δουλειά γίνεται στο παρασκήνιο.
- **Επαναλήψεις:** κάθε εργασία δοκιμάζεται έως 3 φορές με εκθετική αναμονή (5 και 10 δευτερόλεπτα), επιπλέον των επαναλήψεων του HTTP client.
- **Διπλά αιτήματα:** όσο υπάρχει στην ουρά εργασία για την ίδια πηγή και το ίδιο `mode`, δεν μπαίνει δεύτερη.
- **Μία τη φορά:** ο worker εκτελεί μία εργασία κάθε φορά, άρα δύο συγχρονισμοί δεν γράφουν ταυτόχρονα.
- **Καταχώριση πηγών:** ο worker γράφει στην εκκίνηση όλους τους connectors στον πίνακα `sources`, από όπου το API ξέρει ποιες πηγές υπάρχουν.

## Νέος connector

1. Νέα κλάση στο `services/pipeline/pipeline/connectors/` που κληρονομεί το `Connector`, με `key`, `name`, `url`, `extract()` και `transform()`.
2. Προσθήκη στο `CONNECTORS` του `connectors/__init__.py`.
3. Test για το `transform` με ένα δείγμα εγγραφής.

Δεν χρειάζεται αλλαγή στη βάση: η πηγή καταχωρείται αυτόματα στον πίνακα `sources` όταν ξεκινά ο worker.

## Προσωπικά δεδομένα

Τα δεδομένα είναι συνθετικά. Συλλέγονται μόνο στοιχεία που μια πλατφόρμα θα έδειχνε δημόσια σε επαγγελματικό
προφίλ (επωνυμία, περιγραφή, δεξιότητες, πόλη, επαγγελματική ιστοσελίδα). Από το StartupNest δεν κρατάμε στοιχεία
ιδρυτών, μόνο της επιχείρησης.

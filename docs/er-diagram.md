# Σχήμα βάσης

```mermaid
erDiagram
    sources ||--o{ profiles : "παρέχει"
    sources ||--o{ sync_runs : "συγχρονίζεται με"
    profiles ||--o{ similar_profiles : "μοιάζει με"
    profiles ||--o{ potential_partners : "ταιριάζει με"
    profiles ||--o{ cluster_assignments : "ανήκει σε"
    ml_runs ||--o{ similar_profiles : "παράγει"
    ml_runs ||--o{ potential_partners : "παράγει"
    ml_runs ||--o{ clusters : "παράγει"
    clusters ||--o{ cluster_assignments : "περιέχει"

    users ||--o{ sessions : "συνδέεται με"
    users ||--o{ bookmarks : "αποθηκεύει"
    profiles ||--o{ bookmarks : "αποθηκεύεται σε"
    users |o--o{ profiles : "δημιουργεί"
    profiles ||--o| profile_embeddings : "έχει"
    profiles ||--o{ profile_terms : "περιέχει"
    search_terms ||--o{ profile_terms : "εμφανίζεται σε"
    users ||--o{ profile_views : "βλέπει"
    profiles ||--o{ profile_views : "προβάλλεται σε"
    users ||--o{ personal_recommendations : "λαμβάνει"
    profiles ||--o{ personal_recommendations : "προτείνεται σε"
    ml_runs ||--o{ personal_recommendations : "παράγει"

    users {
        uuid id PK
        bytea email_index UK
        bytea email_encrypted
        text password_hash
        user_role role
        boolean personalized
        timestamptz created_at
    }
    sessions {
        bytea token_hash PK
        uuid user_id FK
        timestamptz created_at
        timestamptz expires_at
    }
    bookmarks {
        uuid user_id PK, FK
        uuid profile_id PK, FK
        timestamptz created_at
    }
    profile_views {
        uuid user_id PK, FK
        uuid profile_id PK, FK
        integer views
        timestamptz last_viewed_at
    }
    personal_recommendations {
        bigint run_id PK, FK
        uuid user_id PK, FK
        smallint rank PK
        uuid profile_id FK
        double score
        uuid because_profile_id FK
    }
    profile_embeddings {
        uuid profile_id PK, FK
        text text_hash
        vector offer
        vector need
    }
    profile_terms {
        text term PK, FK
        uuid profile_id PK, FK
        double weight
    }
    search_terms {
        text term PK
        double idf
    }
    sources {
        smallint id PK
        text key UK
        text name
        text url
        boolean enabled
    }
    profiles {
        uuid id PK
        smallint source_id FK "UK μαζί με external_id"
        uuid owner_id FK
        text external_id
        text profile_url
        profile_type type
        text name
        text description
        text sector
        text region
        text[] services
        text[] skills_offered
        text[] skills_needed
        text[] languages
        text[] keywords
        text company_size
        jsonb public_contact
        jsonb attributes
        text content_hash
        boolean is_active
        timestamptz source_updated_at
        timestamptz created_at
        timestamptz updated_at
    }
    sync_runs {
        bigint id PK
        smallint source_id FK
        sync_mode mode
        run_status status
        timestamptz started_at
        timestamptz finished_at
        integer inserted
        integer updated
        integer unchanged
        integer rejected
        integer deactivated
        timestamptz watermark
        text error
    }
    ml_runs {
        bigint id PK
        ml_scenario scenario
        run_status status
        jsonb params
        jsonb metrics
        timestamptz started_at
        timestamptz finished_at
        text error
    }
    similar_profiles {
        bigint run_id PK, FK
        uuid profile_id PK, FK
        smallint rank PK
        uuid similar_profile_id FK
        double score
    }
    potential_partners {
        bigint run_id PK, FK
        uuid profile_id PK, FK
        smallint rank PK
        uuid partner_id FK
        double score
        text[] partner_offers
        text[] partner_needs
    }
    clusters {
        bigint run_id PK, FK
        integer cluster_id PK
        text label
        text[] top_terms
    }
    cluster_assignments {
        bigint run_id PK, FK
        uuid profile_id PK, FK
        integer cluster_id FK
    }
```

## Σχεδιαστικές επιλογές

| Επιλογή | Γιατί |
|---|---|
| Κοινός πυρήνας + `attributes` JSONB | Κάθε πηγή έχει δικά της πεδία. Μια νέα πηγή δεν απαιτεί αλλαγή στο σχήμα. |
| `UNIQUE (source_id, external_id)` | Το upsert μπορεί να τρέξει πολλές φορές χωρίς διπλοεγγραφές. |
| `content_hash` | Στο incremental sync ξεχωρίζει τι άλλαξε πραγματικά. |
| `skills_offered` και `skills_needed` χωριστά | Το matchmaking συγκρίνει τι ψάχνει ο ένας με τι προσφέρει ο άλλος. |
| Δεξιότητες ως `text[]` αντί για πίνακα N:M | Ένα προφίλ είναι μία γραμμή, άρα απλό upsert και απλή ανάγνωση από το Spark. Το κόστος: η ενιαία ορθογραφία των δεξιοτήτων είναι ευθύνη του Transform. |
| `run_id` στα αποτελέσματα ML | Το API δεν δείχνει ποτέ μισογραμμένα αποτελέσματα και μπορούμε να συγκρίνουμε πειράματα. |

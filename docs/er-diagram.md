# Entity-Relationship Diagram — PPDK Digital Learning Platform

This ER diagram reflects `server/prisma/schema.prisma` and the Assignment 1 Logical View.
Note that `Student` intentionally has **no** `email` or `passwordHash` fields to protect learner privacy.

```mermaid
erDiagram
    User ||--o{ EducatorStudentAccess : "has access to"
    Student ||--o{ EducatorStudentAccess : "assigned to"
    Student ||--|| Preference : "configures"
    User ||--o{ Assignment : "creates"
    Student ||--o{ Assignment : "receives"
    Activity ||--o{ Assignment : "scheduled in"
    Student ||--o{ Session : "participates in"
    User ||--o{ Session : "supervises"
    Session ||--o{ Attempt : "contains"
    Assignment ||--o{ Attempt : "fulfilled by"
    Student ||--o{ Attempt : "performs"
    Activity ||--o{ Attempt : "attempted on"
    Attempt ||--o{ Response : "records"
    Attempt ||--o{ RewardTransaction : "earns"
    Student ||--o{ RewardTransaction : "accumulates"
    Attempt ||--o{ EducatorNote : "annotated by"
    Student ||--o{ EducatorNote : "about"
    User ||--o{ EducatorNote : "writes"
    User ||--o{ AuditLog : "triggers"

    User {
        string id PK
        string username UK
        string email UK
        string fullName
        string passwordHash
        string role "ADMIN | EDUCATOR"
        boolean isActive
    }

    Student {
        string id PK
        string displayName
        string ageGroup
        string avatarColor
        string notes
        boolean isActive
    }

    Preference {
        string id PK
        string studentId FK
        boolean audioEnabled
        boolean animationEnabled
        string difficulty "EASY | MEDIUM | HARD"
        boolean rewardsEnabled
        boolean celebrationSoundEnabled
        boolean visualHighContrast
    }

    EducatorStudentAccess {
        string id PK
        string educatorId FK
        string studentId FK
    }

    Activity {
        string id PK
        string code UK
        string title
        string type "LITERACY | NUMERACY | VISUAL_MATCHING"
        string supportedDifficulties
        string questionsJson
        boolean isActive
    }

    Assignment {
        string id PK
        string studentId FK
        string activityId FK
        string assignedByEducatorId FK
        string difficulty
        string status "PENDING | COMPLETED | INCOMPLETE"
        int queueOrder
        boolean showTutorial "play the how-to-play tutorial first"
    }

    Session {
        string id PK
        string studentId FK
        string educatorId FK
        string deviceId
        datetime startedAt
        datetime endedAt
    }

    Attempt {
        string id PK
        string clientId UK "UUID for offline idempotency"
        string sessionId FK
        string assignmentId FK
        string studentId FK
        string activityId FK
        string difficulty
        string status "IN_PROGRESS | COMPLETED | INCOMPLETE"
        int totalQuestions
        int correctCount
        float accuracy
        int retries
        string syncState "SYNCED | PENDING_SYNC | FAILED_SYNC"
    }

    Response {
        string id PK
        string attemptId FK
        string questionId
        string selectedOptionId
        boolean isCorrect
        int retryCount
        int responseTimeMs
    }

    RewardTransaction {
        string id PK
        string studentId FK
        string attemptId FK
        string rewardType "STAR | POINT | BADGE"
        int amount
        string status "PROVISIONAL | CONFIRMED"
    }

    EducatorNote {
        string id PK
        string attemptId FK
        string studentId FK
        string educatorId FK
        string assistanceLevel
        string text
    }

    AuditLog {
        string id PK
        string userId FK
        string action
        string resource
        string details
    }
```

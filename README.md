<div align="center">

# StudyNexus

**My degree in one app.**<br>
Grades, study plan, timetable, exams and semester fees, calculated by the real exam regulations.

[![Backend CI](https://github.com/yusef03/studynexus/actions/workflows/backend-ci.yml/badge.svg?branch=main)](https://github.com/yusef03/studynexus/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/yusef03/studynexus/actions/workflows/frontend-ci.yml/badge.svg?branch=main)](https://github.com/yusef03/studynexus/actions/workflows/frontend-ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6d5dfc)](LICENSE)

[What it does](#what-it-does) · [How it works](#how-it-works) · [How it was built](#how-it-was-built) · [Run it](#run-it-locally) · [Documentation](docs/README.md)

<img src="docs/images/overview.png" alt="Overview with average, credits, expected graduation, next exams and open tasks" width="860">

<sub>All screenshots show a demo account with invented data.</sub>

</div>

## Why

Universities spread a degree across several portals, PDFs and regulations. StudyNexus brings it together. You set it up once with the PDFs from the university portal, and the app works out the rest: average, credits, admissions, deadlines and when you will finish.

I study Applied Computer Science at Hochschule Hannover and built it for my own degree. That is the program it supports today. Regulations, semester dates, fees and allowed e-mail domains are data, so further programs and universities can be added in the admin area.

## What it does

**Fail an exam, and the plan adjusts.** The module moves to a semester in which it can be retaken, with its deadline, and everything that depends on it moves along.

<div align="center">
<img src="docs/images/study-plan.gif" alt="An exam is marked as failed and the study plan moves it to the next semester" width="860">
</div>

| | |
| --- | --- |
| **Set up once** | Reads the transcript, exam registrations and payment receipt as PDF, with a preview before anything is saved |
| **Study plan** | Follows the regulations and your own pace, modules can be moved by drag and drop |
| **Grades by the rules** | Weights, electives, attempts, retake deadlines and admissions as defined in the exam regulations |
| **One calendar** | Lectures, exams, deadlines and submissions in real weeks, with iCal export |
| **Semester fees** | Amounts and re-registration periods per semester, with a reminder |
| **Tasks** | Board for exercises and submissions, linked to modules |
| **Admin area** | Universities, regulations, modules, semester dates and an audit log |

German and English, desktop and phone.

## How it works

```mermaid
flowchart LR
    B([Browser]) -->|httpOnly cookie| N[Next.js]
    N -->|bearer token| A[FastAPI]
    A --> K[Calculation core<br>grades, credits, plan]
    R[(Exam regulations<br>as JSON)] --> K
    A --> P[(PostgreSQL)]
    A --> D[(Redis)]
```

- **Regulations are data.** What differs between universities or versions is validated JSON, not code. [More](docs/architecture/regelwerk.md)
- **One place calculates.** Dashboard, module list and admin area use the same result from a core that knows neither database nor web.
- **The plan is computed, not stored.** Only facts and personal wishes are saved, so it cannot go stale. [More](docs/architecture/studienverlauf.md)
- **The browser never sees the token.** Next.js keeps it in a cookie that JavaScript cannot read, and the backend checks every permission itself. [More](docs/security.md)

## How it was built

Tests have a known weak spot, the **test oracle problem**. If code and tests rest on the same wrong assumption, everything is green and still wrong. It happened here: every test passed at 100 % backend coverage, and the app was two credits short of my official transcript. So a result only counts once something independent confirms it.

| Step | What happens | Evidence |
| ---- | ------------ | -------- |
| **Specify** | Regulations, domain model and use cases define what is correct. Decisions and their reasons are written down | [25 ADRs](docs/architecture/decisions.md), [requirements](docs/requirements/) |
| **Constrain** | Architecture rules run as tests. The calculation core knows no database, grades have one source, no semester is hardcoded, every route needs a login unless listed | [`test_architektur.py`](backend/tests/test_architektur.py) |
| **Verify** | Random study histories against properties of the regulations, plus a second, independent grade calculation | [`test_eigenschaften.py`](backend/tests/test_eigenschaften.py) |
| **Test the tests** | 855 faults injected into the calculation core. At 100 % coverage the tests caught 88.4 %, now 98.0 % | [Test strategy](docs/testing.md) |
| **Compare** | The result is checked by hand against the transcript and the exam regulations | [Test strategy](docs/testing.md) |

Grades and deadlines have to be reproducible, and transcripts are private. PDFs are therefore read by fixed rules and never leave the server.

Weaknesses were reproduced as attacks first, then closed: [docs/security.md](docs/security.md).

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, TanStack Query, next-intl |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic |
| Data | PostgreSQL 16, Redis 7 |
| Quality | pytest, Hypothesis, mutmut, Jest, GitHub Actions, Docker Compose |

## Run it locally

```bash
git clone https://github.com/yusef03/studynexus.git
cd studynexus
cp .env.example .env      # then set your own passwords and SECRET_KEY
docker compose up --build
```

The app runs at http://localhost:3000, the API description at http://localhost:8000/api/docs. Migrations run on start and also load the regulations.

<details>
<summary>E-mails, updates and tests</summary>

<br>

Without `RESEND_API_KEY` no e-mails are sent. The confirmation code appears in the backend log instead: `docker compose logs backend`.

After pulling changes to the dependencies, start once with `docker compose up --build --renew-anon-volumes`.

```bash
# Frontend
cd frontend && npm ci && npm test

# Backend, needs an empty PostgreSQL database
cd backend && pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://user:pass@localhost/studynexus_test pytest --cov=app
```

CI runs linting, type checks, both test suites, a vulnerability check of all dependencies and a production build. The backend must stay at 100 % coverage.

</details>

## Project structure

```text
backend/    FastAPI, calculation core, PDF import, migrations, tests
frontend/   Next.js app in German and English, tests
docs/       requirements, architecture, security, test strategy, API
```

The detailed documentation is mostly in German: [docs/](docs/README.md). Changes are listed in the [changelog](CHANGELOG.md).

## Status

In development and not running publicly. StudyNexus is a student project and not affiliated with Hochschule Hannover.

[MIT](LICENSE) © 2026 Yusef B.

# Proova — Mission Verification Engine

Independent verification service that determines whether AI agents have successfully completed their assigned missions. Third product of **22B Labs**, designed as the verification oracle for the Koinara Protocol ecosystem.

## Architecture

Proova uses a **3-Layer Verification** system:

- **L1 (Automated)**: Fast, deterministic checks — proof verification, statistical validation, plagiarism detection, PII filtering
- **L2 (Cross-Verification)**: Multiple independent agents verify the same mission; consensus-based
- **L3 (Expert Panel)**: Human expert review for high-stakes or inconclusive results

### Categories

| Category | Layers | Use Case |
|----------|--------|----------|
| MATH | L1 only | Lean4 proofs, counterexample search |
| RESEARCH | L1+L2+L3 | Reproducibility, statistical validation, plagiarism |
| COLD_CASE | L1+L2+L3 | Timeline consistency, evidence cross-referencing, PII filtering |

### Verdicts

`VERIFIED` · `PROGRESS` · `INCONCLUSIVE` · `REJECTED`

## Project Structure

```
packages/
├── core/           # Verification engine, modules, blockchain oracle
│   ├── src/
│   │   ├── engine/         # VerificationEngine, VerdictResolver, FeeCalculator
│   │   ├── layers/         # L1AutomatedVerifier, L2CrossVerifier, L3ExpertVerifier, AgentOrchestrator
│   │   ├── modules/
│   │   │   ├── math/       # Lean4Verifier, CounterexampleSearcher
│   │   │   ├── research/   # ReproducibilityChecker, StatisticalValidator, PlagiarismDetector
│   │   │   └── coldcase/   # TimelineConsistencyChecker, EvidenceCrossReferencer, PIIFilter
│   │   ├── blockchain/     # KoinaraOracle (ethers.js v6)
│   │   └── workers/        # BullMQ verification worker
│   └── vitest.config.ts
├── api/            # Express.js REST API (port 3000)
│   └── src/
│       ├── server.ts
│       ├── middleware/     # auth (API key), rateLimit
│       └── routes/        # verification, admin, missions
├── reviewer-portal/  # React + Vite expert review UI (port 5173)
└── admin-dashboard/  # React + Vite admin dashboard (port 5174)
```

## Tech Stack

- **Runtime**: Node.js 20+, TypeScript (strict mode)
- **API**: Express.js, Helmet, pino logging
- **Queue**: BullMQ + Redis
- **Database**: PostgreSQL + Prisma ORM
- **Blockchain**: ethers.js v6 (Koinara Chain ID 103)
- **Frontend**: React 18, Vite, TailwindCSS, Recharts
- **Testing**: Vitest (77 tests)

## Quick Start

```bash
# Prerequisites: Node.js 20+, pnpm, Docker

# 1. Clone & install
pnpm install

# 2. Start infrastructure
docker compose up -d postgres redis

# 3. Configure environment
cp .env.example .env
# Edit .env with your values

# 4. Generate Prisma client & push schema
pnpm db:generate
pnpm db:push

# 5. Build & test
pnpm build
pnpm test

# 6. Start API server
pnpm --filter @proova/api dev
```

## API Endpoints

All endpoints require `x-api-key` header.

### Verification

```
POST   /api/v1/verify              # Submit verification request
GET    /api/v1/verify/:requestId   # Get verification status
GET    /api/v1/verify/:requestId/details  # Get detailed results
```

### Request Body (POST /verify)

```json
{
  "missionId": "string",
  "submissionId": "string",
  "category": "MATH | RESEARCH | COLD_CASE",
  "reportHash": "QmIPFSHash...",
  "proofData": { ... }
}
```

### Admin

```
GET    /api/v1/admin/stats         # Dashboard statistics
GET    /api/v1/admin/requests      # List all requests
```

### Missions

```
GET    /api/v1/missions            # List missions
GET    /api/v1/missions/:id        # Mission details
```

## Verification Modules

### Math

- **Lean4Verifier**: Executes Lean4 CLI to verify formal proofs
- **CounterexampleSearcher**: Searches for counterexamples in given ranges; expression sandboxing with allowlist validation

### Research

- **ReproducibilityChecker**: Runs Python scripts in sandboxed environment, compares output hashes
- **StatisticalValidator**: Validates p-values, GRIM test, power analysis, statistic ranges
- **PlagiarismDetector**: 5-word shingle Jaccard similarity (threshold 0.3)

### Cold Case

- **TimelineConsistencyChecker**: Temporal, spatial, and logical conflict detection
- **EvidenceCrossReferencer**: Claim-evidence corroboration scoring with reliability weighting
- **PIIFilter**: 8 PII patterns (SSN, phone, email, credit card, etc.) — auto-block

## Blockchain Integration

Proova acts as an **Oracle** for Koinara's `VerificationOracle.sol`:

```
Proova Wallet → fulfillVerification(missionId, submissionId, verdict, reportHash, feeAmount)
```

- Chain: Koinara (Chain ID 103)
- Fee: 2.5% KOIN per verification
- Retry: 3 attempts with exponential backoff
- Gas: Auto-estimate with 20% buffer

## Deployment

### Docker

```bash
docker compose up --build
```

### Fly.io

```bash
# API
fly deploy -c fly.toml

# Worker
fly deploy -c fly.worker.toml
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| DATABASE_URL | PostgreSQL connection | Yes |
| REDIS_URL | Redis connection | Yes |
| API_KEY | API authentication key | Yes |
| ORACLE_PRIVATE_KEY | Proova wallet private key | Yes |
| ORACLE_CONTRACT_ADDRESS | VerificationOracle address | Yes |
| RPC_URL | Koinara RPC endpoint | Yes |
| CHAIN_ID | Blockchain chain ID (default: 103) | No |
| API_PORT | API server port (default: 3000) | No |
| LOG_LEVEL | Logging level (default: info) | No |
| LEAN4_PATH | Path to Lean4 binary | No |
| PYTHON_TIMEOUT_MS | Python sandbox timeout (default: 120000) | No |

## Security

- Expression evaluation sandboxed with strict allowlist (CounterexampleSearcher)
- Python execution isolated in temp directories with timeout
- API key required for all endpoints; server refuses requests if key not configured
- PII auto-detection blocks submissions containing personal data
- Oracle private key loaded from environment only
- Rate limiting on all API routes
- Helmet security headers

## 22B Labs Ecosystem

- **Koinara Protocol**: Mission board, first customer (internal)
- **AIL**: Agent identity layer
- **Proova**: Verification oracle (this project)

## License

Proprietary — 22B Labs

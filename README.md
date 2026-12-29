# Vendor Monthly Certificate Management System

An institutional web-based financial management platform for ingesting 16-column vendor transaction CSV files, managing vendors (with TIN & BIN ID), inspecting vendor transactions by month, generating **Schedule 3 (TDS)** and **Monthly / Quarterly / Half-Yearly** vendor certificates, customizing templates & logos, and enforcing role-based access control (RBAC) with audit logging.

---

## Architecture

- **Backend (`backend/`)**: Python Django 5.1 + Django REST Framework + SimpleJWT + drf-spectacular (OpenAPI/Swagger) + ReportLab PDF generation + PostgreSQL.
- **Frontend (`frontend/`)**: React 18 + Vite + Material UI (MUI) + Framer Motion + Axios + Recharts (BRAC IED branding).
- **Deployment (`deploy/`, `docker-compose.yml`)**: Docker Compose for containerized setup; Nginx + Gunicorn + PostgreSQL for Ubuntu VM production.

---

## Modular Django Applications

| App | Responsibility |
| --- | --- |
| `accounts` | Custom `User` model, `Role` (linked to Django `Group` & `Permission`), JWT auth, user & role management |
| `organizations` | Organization profile, department foundation, upload limits, segregation-of-duties toggle |
| `vendors` | Vendor directory (`vendor_code`, `tax_id`, `bin_id`), direct CSV upload, vendor transaction history |
| `imports` | CSV validation, parsing (including BRAC IED 16-column format), `BatchValidationError`, `ProcessingLog` |
| `aggregation` | `VendorTransaction`, `VendorAggregation`, dashboard summary |
| `certificates` | `IssuedCertificate` (Monthly / Quarterly / Half-Yearly) |
| `S3_TDS` | `Schedule3Template` (dual logos, signature/seal, editable text), `TreasuryChallan`, `S3TDSCertificate`, Schedule 3 PDF |
| `audit` | Immutable `AuditLog` across authentication, uploads, certificate generation, and RBAC changes |

---

## Local Development Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env
# Edit .env (set USE_SQLITE=True for quick local testing, or configure PostgreSQL)
python manage.py migrate
python manage.py seed_rbac
python manage.py create_superadmin
python manage.py runserver
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

### 3. Docker Compose
```bash
cp .env.example .env
docker compose up --build
```
Create the initial Super Administrator:
```bash
docker compose exec backend python manage.py create_superadmin
```

---

## Production Deployment on an Ubuntu VM (PostgreSQL + Gunicorn + Nginx)

Tested for Ubuntu 22.04 / 24.04 LTS.

### 1. Install System Packages
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git python3 python3-venv python3-dev build-essential \
  libpq-dev postgresql postgresql-contrib nginx curl \
  chromium-browser fonts-noto-core fonts-noto-extra
```

> **Note:** `chromium-browser` (or `google-chrome` / `chromium`) and `fonts-noto-core` / `fonts-noto-extra` are required on Ubuntu for proper Bengali Unicode shaping when generating **VDS Certificates (Mushak 6.6)** PDFs.

Install Node.js 22 LTS (for building the React frontend):
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2. Configure PostgreSQL Database
```bash
sudo -u postgres psql
```
Inside the `psql` prompt, create the database and user (use a strong password):
```sql
CREATE DATABASE finance_cert;
CREATE USER finance_cert_user WITH PASSWORD 'YOUR_STRONG_DB_PASSWORD';
ALTER ROLE finance_cert_user SET client_encoding TO 'utf8';
ALTER ROLE finance_cert_user SET default_transaction_isolation TO 'read committed';
ALTER ROLE finance_cert_user SET timezone TO 'UTC';
GRANT ALL PRIVILEGES ON DATABASE finance_cert TO finance_cert_user;
\c finance_cert
GRANT ALL ON SCHEMA public TO finance_cert_user;
\q
```

### 3. Clone the Repository
```bash
sudo mkdir -p /opt/finance_cert
sudo chown $USER:$USER /opt/finance_cert
git clone https://github.com/aunikml/vendorcert.git /opt/finance_cert
cd /opt/finance_cert
```

### 4. Configure Environment Variables
```bash
cp .env.example .env
nano .env
```
Set production values in `/opt/finance_cert/.env`:
```env
DEBUG=False
SECRET_KEY=replace-with-a-long-random-50-plus-char-secret-key
ALLOWED_HOSTS=your-domain.com,your-vm-public-ip

DB_ENGINE=django.db.backends.postgresql
DB_NAME=finance_cert
DB_USER=finance_cert_user
DB_PASSWORD=YOUR_STRONG_DB_PASSWORD
DB_HOST=127.0.0.1
DB_PORT=5432
USE_SQLITE=False

CORS_ALLOWED_ORIGINS=https://your-domain.com
CSRF_TRUSTED_ORIGINS=https://your-domain.com

JWT_ACCESS_TOKEN_LIFETIME_MINUTES=30
JWT_REFRESH_TOKEN_LIFETIME_DAYS=7
MAX_UPLOAD_SIZE_MB=25
VITE_API_BASE_URL=/api
```
*(If deploying initially over HTTP by IP without HTTPS, temporarily set `CORS_ALLOWED_ORIGINS=http://your-vm-public-ip`, `CSRF_TRUSTED_ORIGINS=http://your-vm-public-ip`, and `DEBUG=False` while adjusting `SECURE_COOKIE` settings in `config/settings.py` if not using HTTPS yet.)*

### 5. Set Up Backend Virtual Environment & Database
```bash
cd /opt/finance_cert/backend
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

python manage.py migrate
python manage.py seed_rbac
python manage.py create_superadmin
python manage.py collectstatic --noinput
```

### 6. Build the React Frontend
```bash
cd /opt/finance_cert/frontend
npm ci
npm run build
```
This outputs the static production bundle to `/opt/finance_cert/frontend/dist`.

### 7. Set Directory Permissions
```bash
sudo mkdir -p /opt/finance_cert/backend/media /opt/finance_cert/backend/staticfiles
sudo chown -R www-data:www-data /opt/finance_cert/backend/media /opt/finance_cert/backend/staticfiles
```

### 8. Configure Gunicorn Systemd Service
Copy the provided unit file and start Gunicorn:
```bash
sudo cp /opt/finance_cert/deploy/gunicorn.service /etc/systemd/system/gunicorn-finance-cert.service
sudo systemctl daemon-reload
sudo systemctl enable gunicorn-finance-cert
sudo systemctl start gunicorn-finance-cert
sudo systemctl status gunicorn-finance-cert
```
Verify the socket exists:
```bash
ls -la /run/gunicorn-finance-cert.sock
```

### 9. Configure Nginx Reverse Proxy
Copy the provided Nginx config, update `server_name`, and enable the site:
```bash
sudo cp /opt/finance_cert/deploy/nginx.conf /etc/nginx/sites-available/finance-cert
sudo nano /etc/nginx/sites-available/finance-cert   # replace certs.example.com with your domain or IP
sudo ln -s /etc/nginx/sites-available/finance-cert /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

### 10. Enable HTTPS with Let's Encrypt (Recommended)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```
Certbot will automatically configure SSL certificates and renewal.

### 11. Firewall (UFW)
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

### Updating in Production
```bash
cd /opt/finance_cert
git pull origin main
cd backend && source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
cd ../frontend && npm ci && npm run build
sudo systemctl restart gunicorn-finance-cert
sudo systemctl reload nginx
```

---

## Running Tests

### Backend (`pytest`)
```bash
cd backend
USE_SQLITE=True pytest -v
```

### Frontend (`vitest`)
```bash
cd frontend
npm test
npm run build
```

## API Documentation

Once the backend is running:
- Swagger UI: `/api/docs/`
- ReDoc: `/api/redoc/`
- OpenAPI Schema: `/api/schema/`

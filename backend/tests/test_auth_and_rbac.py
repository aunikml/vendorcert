import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from accounts.models import User, Role
from audit.models import AuditLog
from imports.models import CertificateBatch
from organizations.models import Organization


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def seeded_roles(db):
    call_command('seed_rbac')
    return {r.name: r for r in Role.objects.all()}


@pytest.mark.django_db
def test_login_and_rbac_enforcement(api_client, seeded_roles):
    operator = User.objects.create_user(
        username='operator1',
        email='op1@example.com',
        full_name='Operator One',
        password='StrongPassword123!',
        role=seeded_roles['Data Entry Operator'],
    )
    reviewer = User.objects.create_user(
        username='reviewer1',
        email='rev1@example.com',
        full_name='Reviewer One',
        password='StrongPassword123!',
        role=seeded_roles['Reviewer / Approver'],
    )

    # Login as operator
    resp = api_client.post('/api/auth/login/', {'username': 'operator1', 'password': 'StrongPassword123!'}, format='json')
    assert resp.status_code == 200
    assert 'access' in resp.data
    op_token = resp.data['access']

    # Operator cannot list users (403)
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {op_token}')
    users_resp = api_client.get('/api/users/')
    assert users_resp.status_code == 403

    # Operator can create a batch
    batch_resp = api_client.post('/api/batches/', {
        'reporting_month': 12,
        'reporting_year': 2026,
        'financial_year': '2026-2027',
    }, format='json')
    assert batch_resp.status_code == 201
    batch_id = batch_resp.data['id']

    # Operator cannot approve a batch (403)
    batch = CertificateBatch.objects.get(id=batch_id)
    batch.status = CertificateBatch.STATUS_READY_FOR_REVIEW
    batch.save()
    approve_resp = api_client.post(f'/api/batches/{batch_id}/approve/')
    assert approve_resp.status_code == 403

    # Reviewer can approve another user's batch
    rev_login = api_client.post('/api/auth/login/', {'username': 'reviewer1', 'password': 'StrongPassword123!'}, format='json')
    rev_token = rev_login.data['access']
    api_client.credentials(HTTP_AUTHORIZATION=f'Bearer {rev_token}')
    approve_resp2 = api_client.post(f'/api/batches/{batch_id}/approve/')
    assert approve_resp2.status_code == 200
    assert approve_resp2.data['status'] == CertificateBatch.STATUS_APPROVED
    assert AuditLog.objects.filter(action='approve_batch', object_id=str(batch_id)).exists()


@pytest.mark.django_db
def test_segregation_of_duties_prevents_self_approval(api_client, seeded_roles):
    org = Organization.get_settings()
    org.segregation_of_duties_enabled = True
    org.save()

    admin = User.objects.create_user(
        username='admin1',
        email='admin1@example.com',
        full_name='Admin One',
        password='StrongPassword123!',
        role=seeded_roles['Administrator'],
    )
    login = api_client.post('/api/auth/login/', {'username': 'admin1', 'password': 'StrongPassword123!'}, format='json')
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    batch = CertificateBatch.objects.create(
        reporting_month=12,
        reporting_year=2026,
        financial_year='2026-2027',
        uploaded_by=admin,
        status=CertificateBatch.STATUS_READY_FOR_REVIEW,
    )
    resp = api_client.post(f'/api/batches/{batch.id}/approve/')
    assert resp.status_code == 403

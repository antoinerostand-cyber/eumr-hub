# Data dictionary

Generated from the live schema (migrations 001–011). Every table in `app` except identity/staging/configuration tables has `id` = its record envelope in `app.records`. `fts` search columns omitted. Vocabulary columns are validated by `app.check_vocab()` triggers against `app.vocab_terms` (stages `impl_stage`, verdicts `full_test`, …). Sub-issues carry `taxonomy_version` (v02 legacy, v03 active).

## `app.assessments`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| solution_id | uuid | yes |  |
| pilot_id | uuid | yes |  |
| dimension | text | no |  |
| value | text | no |  |
| previous_value | text | yes |  |
| scope | text | yes |  |
| rationale | text | yes |  |
| assessor_id | uuid | yes |  |
| approval_state | text | no | 'provisional'::text |
| effective_date | date | no | CURRENT_DATE |

## `app.audit_events`

| column | type | null | default |
|---|---|---|---|
| id | bigint | no | nextval('app.audit_events_id_seq'::regclass) |
| at | timestamptz | no | now() |
| actor_id | uuid | yes |  |
| action | text | no |  |
| record_type | text | yes |  |
| record_id | uuid | yes |  |
| details | jsonb | yes |  |

## `app.challenges`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| solution_id | uuid | yes |  |
| pilot_id | uuid | yes |  |
| target_field | text | yes |  |
| statement | text | no |  |
| evidence | text | yes |  |
| proposed_correction | text | yes |  |
| conflict_declaration | text | yes |  |
| response | text | yes |  |
| disposition | text | no | 'open'::text |

## `app.code_counters`

| column | type | null | default |
|---|---|---|---|
| prefix | text | no |  |
| next_value | integer | no |  |

## `app.communities`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| name | text | no |  |
| short_name | text | yes |  |
| description | text | yes |  |
| coordinators | text | yes |  |

## `app.contributions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| contribution_type | text | no |  |
| title | text | no |  |
| narrative | text | yes |  |
| proposed_issue_ids | ARRAY(_uuid) | no | '{}'::uuid[] |
| help_classify | boolean | no | false |
| source_reference | text | yes |  |
| scope | text | yes |  |
| limitations | text | yes |  |
| conflict_disclosure | text | yes |  |
| rights_assertion | text | yes |  |
| requested_sharing | text | no | 'restricted'::text |
| requested_attribution | text | no | 'none'::text |
| workflow_state | text | no | 'draft'::text |

## `app.documents`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| storage_key | text | no |  |
| file_name | text | no |  |
| sha256 | text | no |  |
| mime_type | text | no |  |
| size_bytes | bigint | no |  |
| rights | text | yes |  |
| scan_status | text | no | 'pending'::text |

## `app.evidence_items`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| claim | text | no |  |
| summary | text | yes |  |
| locator | text | yes |  |
| provenance | text | no | 'reported'::text |
| evidence_quality | ARRAY(_text) | no | '{}'::text[] |
| scope | text | yes |  |
| products | ARRAY(_text) | no | '{}'::text[] |
| jurisdictions | ARRAY(_text) | no | '{}'::text[] |
| relevance | text | yes |  |
| limitations | text | yes |  |
| sample_uncertainty | text | yes |  |
| independent_status | text | no | 'not_independent'::text |

## `app.evidence_links`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| evidence_id | uuid | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| solution_id | uuid | yes |  |
| pilot_id | uuid | yes |  |
| precedent_id | uuid | yes |  |
| stance | text | no | 'context'::text |
| note | text | yes |  |

## `app.evidence_sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| evidence_id | uuid | no |  |
| source_id | uuid | no |  |
| locator | text | yes |  |

## `app.group_members`

| column | type | null | default |
|---|---|---|---|
| group_id | uuid | no |  |
| user_id | uuid | no |  |
| added_by | uuid | yes |  |
| added_at | timestamptz | no | now() |

## `app.groups`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| slug | text | no |  |
| name | text | no |  |
| kind | text | no | 'team'::text |
| description | text | yes |  |
| created_at | timestamptz | no | now() |

## `app.import_batches`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| file_name | text | no |  |
| checksum | text | no |  |
| mode | text | no |  |
| status | text | no | 'running'::text |
| started_at | timestamptz | no | now() |
| finished_at | timestamptz | yes |  |
| operator | text | yes |  |
| summary | jsonb | yes |  |

## `app.import_log`

| column | type | null | default |
|---|---|---|---|
| id | bigint | no | nextval('app.import_log_id_seq'::regclass) |
| batch_id | uuid | no |  |
| severity | text | no |  |
| sheet | text | yes |  |
| row_number | integer | yes |  |
| record_key | text | yes |  |
| code | text | no |  |
| message | text | no |  |

## `app.import_rows`

| column | type | null | default |
|---|---|---|---|
| batch_id | uuid | no |  |
| sheet | text | no |  |
| row_number | integer | no |  |
| raw | jsonb | no |  |
| outcome | text | no |  |

## `app.investigation_actions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| question | text | no |  |
| proposed_test | text | yes |  |
| assigned_user_id | uuid | yes |  |
| assigned_community_id | uuid | yes |  |
| evidence_holder | text | yes |  |
| priority | text | no | 'medium'::text |
| status | text | no | 'open'::text |
| due_date | date | yes |  |
| outcome | text | yes |  |

## `app.invitations`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| token_hash | text | no |  |
| user_id | uuid | no |  |
| created_by | uuid | yes |  |
| created_at | timestamptz | no | now() |
| expires_at | timestamptz | no |  |
| accepted_at | timestamptz | yes |  |

## `app.issue_communities`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| issue_id | uuid | no |  |
| community_id | uuid | no |  |
| role | text | no | 'contributing'::text |

## `app.issue_links`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| from_issue_id | uuid | no |  |
| to_issue_id | uuid | no |  |
| relationship | text | no |  |
| rationale | text | yes |  |

## `app.issue_sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| issue_id | uuid | no |  |
| source_id | uuid | no |  |
| locator | text | yes |  |
| context | text | yes |  |

## `app.issues`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| title | text | no |  |
| definition | text | yes |  |
| why_it_matters | text | yes |  |
| lead_community_id | uuid | no |  |
| impact | smallint | yes |  |
| effort | smallint | yes |  |
| readiness | text | no | 'not_assessed'::text |
| readiness_approval | text | no | 'provisional'::text |
| evidence_state | text | yes |  |
| evidence_narrative | text | yes |  |
| unproven | text | yes |  |
| next_test | text | yes |  |
| assessment_scope | text | yes |  |
| products | ARRAY(_text) | no | '{}'::text[] |
| jurisdictions | ARRAY(_text) | no | '{}'::text[] |
| assessment_status | text | yes |  |
| investigation_priority | text | yes |  |
| baseline_update | text | yes |  |
| review_state_text | text | yes |  |

## `app.observations`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| period | text | no |  |
| sub_issue_id | uuid | no |  |
| impl_code | text | no |  |
| setting | text | yes |  |
| observed_milestone | text | yes |  |
| next_milestone | text | yes |  |
| full_test_code | text | no | 'NA'::text |
| component_verdicts | jsonb | yes |  |
| evidence_basis | text | yes |  |
| regulatory_status_text | text | yes |  |
| sources | text | yes |  |
| review_date | date | yes |  |
| movement_note | text | yes |  |
| change_kind | text | no |  |
| event_date | date | yes |  |
| owner_text | text | yes |  |
| owner_user_id | uuid | yes |  |
| reviewer_id | uuid | yes |  |
| corrects_id | uuid | yes |  |
| correction_reason | text | yes |  |
| is_current | boolean | no | true |

## `app.organisation_aliases`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| organisation_id | uuid | no |  |
| alias | text | no |  |
| approved_by | text | yes |  |

## `app.organisation_communities`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| organisation_id | uuid | no |  |
| community_id | uuid | no |  |

## `app.organisation_issues`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| organisation_id | uuid | no |  |
| issue_id | uuid | no |  |

## `app.organisations`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| name | text | no |  |
| entity_kind | text | no | 'unreviewed'::text |
| category | text | yes |  |
| geography | text | yes |  |
| website | text | yes |  |
| engagement_status | text | yes |  |
| potential_contribution | text | yes |  |
| communities_raw | text | yes |  |
| issue_ids_raw | text | yes |  |
| public_attribution_permission | boolean | no | false |

## `app.pilot_issues`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| pilot_id | uuid | no |  |
| issue_id | uuid | no |  |

## `app.pilot_solutions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| pilot_id | uuid | no |  |
| solution_id | uuid | no |  |

## `app.pilots`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| title | text | no |  |
| objective | text | yes |  |
| products | ARRAY(_text) | no | '{}'::text[] |
| chain_configuration | text | yes |  |
| geography | text | yes |  |
| scope | text | yes |  |
| period_text | text | yes |  |
| design | text | yes |  |
| data_completeness | text | yes |  |
| success_criteria | text | yes |  |
| results | text | yes |  |
| results_status | text | no | 'not_reported'::text |
| uncertainties | text | yes |  |
| assurance | text | yes |  |
| authority_involvement | text | yes |  |
| acceptance_scope | text | yes |  |
| replication_limits | text | yes |  |
| maturity | text | no | 'not_assessed'::text |
| evidence_quality | ARRAY(_text) | no | '{}'::text[] |
| regulatory_status | text | no | 'not_assessed'::text |
| environmental_effect | text | no | 'unknown'::text |
| publication_permission | text | no | 'not_granted'::text |

## `app.precedent_issue_links`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| precedent_id | uuid | no |  |
| issue_id | uuid | no |  |
| rationale | text | yes |  |

## `app.precedent_sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| precedent_id | uuid | no |  |
| source_id | uuid | no |  |
| locator | text | yes |  |

## `app.publication_approvals`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| request_id | uuid | no |  |
| approver_id | uuid | no |  |
| statement | text | no |  |

## `app.publication_requests`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| kind | text | no |  |
| title | text | no |  |
| summary | text | yes |  |
| payload | jsonb | no |  |
| source_record_ids | ARRAY(_uuid) | no |  |
| redaction_notes | text | yes |  |
| status | text | no | 'proposed'::text |
| release_id | uuid | yes |  |

## `app.record_permissions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| record_id | uuid | no |  |
| user_id | uuid | yes |  |
| group_id | uuid | yes |  |
| level | smallint | no |  |
| granted_by | uuid | yes |  |
| granted_at | timestamptz | no | now() |
| expires_at | timestamptz | yes |  |

## `app.records`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| record_type | text | no |  |
| owner_user_id | uuid | no |  |
| access_level | text | no | 'internal'::text |
| review_status | text | no | 'draft'::text |
| publication_state | text | no | 'not_proposed'::text |
| attribution_permission | text | no | 'not_granted'::text |
| derived_publication_permission | text | no | 'not_granted'::text |
| contains_personal_data | boolean | no | false |
| archived | boolean | no | false |
| import_key | text | yes |  |
| import_batch_id | uuid | yes |  |
| source_sheet | text | yes |  |
| source_row | integer | yes |  |
| source_values | jsonb | yes |  |
| import_hash | text | yes |  |
| locally_modified | boolean | no | false |
| created_at | timestamptz | no | now() |
| created_by | uuid | yes |  |
| updated_at | timestamptz | no | now() |
| updated_by | uuid | yes |  |

## `app.regulatory_decisions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| pilot_id | uuid | yes |  |
| solution_id | uuid | yes |  |
| decision_kind | text | no | 'stakeholder_expectation'::text |
| authority | text | yes |  |
| jurisdiction | text | yes |  |
| decision_date | date | yes |  |
| scope_conditions | text | yes |  |
| document_source_id | uuid | yes |  |
| validity | text | yes |  |
| recognition_status | text | no | 'not_assessed'::text |

## `app.regulatory_precedents`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| jurisdiction | text | no |  |
| instrument | text | yes |  |
| provision | text | yes |  |
| record_kind | text | no | 'research_lead'::text |
| instrument_status | text | no | 'not_verified'::text |
| effective_date | date | yes |  |
| applicability_date | date | yes |  |
| dates_note | text | yes |  |
| mechanism | text | yes |  |
| implementation_results | text | yes |  |
| enforcement | text | yes |  |
| transferability | text | yes |  |
| limits | text | yes |  |
| provenance_note | text | yes |  |

## `app.regulatory_requirements`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| instrument | text | no |  |
| provision | text | no |  |
| description | text | yes |  |
| products | ARRAY(_text) | no | '{}'::text[] |
| affected_actor | text | yes |  |
| jurisdiction | text | no | 'EU'::text |
| applicability_date | date | yes |  |
| dates_note | text | yes |  |
| instrument_status | text | no | 'not_verified'::text |
| source_id | uuid | yes |  |
| legal_review_status | text | no | 'unreviewed'::text |

## `app.report_snapshots`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| template | text | no |  |
| title | text | no |  |
| audience | text | no |  |
| parameters | jsonb | no | '{}'::jsonb |
| content | jsonb | no |  |
| included_record_ids | ARRAY(_uuid) | no | '{}'::uuid[] |

## `app.requirement_issue_links`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| requirement_id | uuid | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| coverage_status | text | no | 'unreviewed'::text |
| rationale | text | yes |  |

## `app.review_months`

| column | type | null | default |
|---|---|---|---|
| period | text | no |  |
| status | text | no | 'draft'::text |
| note | text | yes |  |
| opened_by | uuid | yes |  |
| opened_at | timestamptz | no | now() |
| closed_by | uuid | yes |  |
| closed_at | timestamptz | yes |  |

## `app.revisions`

| column | type | null | default |
|---|---|---|---|
| id | bigint | no | nextval('app.revisions_id_seq'::regclass) |
| record_id | uuid | no |  |
| table_name | text | no |  |
| at | timestamptz | no | now() |
| actor_id | uuid | yes |  |
| old_row | jsonb | yes |  |
| new_row | jsonb | yes |  |

## `app.role_grants`

| column | type | null | default |
|---|---|---|---|
| user_id | uuid | no |  |
| role | text | no |  |
| granted_by | uuid | yes |  |
| granted_at | timestamptz | no | now() |

## `app.sessions`

| column | type | null | default |
|---|---|---|---|
| token_hash | text | no |  |
| user_id | uuid | no |  |
| created_at | timestamptz | no | now() |
| expires_at | timestamptz | no |  |
| last_seen_at | timestamptz | no | now() |

## `app.settings`

| column | type | null | default |
|---|---|---|---|
| key | text | no |  |
| value | text | no |  |
| updated_at | timestamptz | no | now() |

## `app.solution_issue_links`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| solution_id | uuid | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| coverage | text | no | 'not_assessed'::text |
| mechanism | text | yes |  |
| assumptions | text | yes |  |
| limitations | text | yes |  |

## `app.solution_organisations`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| solution_id | uuid | no |  |
| organisation_id | uuid | no |  |
| role | text | no | 'provider'::text |
| match_basis | text | no | 'curator'::text |

## `app.solution_sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| solution_id | uuid | no |  |
| source_id | uuid | no |  |
| locator | text | yes |  |

## `app.solutions`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| title | text | no |  |
| provider_text | text | yes |  |
| description | text | yes |  |
| solution_type | text | yes |  |
| is_research_lead | boolean | no | false |
| applicability | text | yes |  |
| products | ARRAY(_text) | no | '{}'::text[] |
| geography | text | yes |  |
| maturity | text | no | 'not_assessed'::text |
| evidence_quality | ARRAY(_text) | no | '{}'::text[] |
| regulatory_status | text | no | 'not_assessed'::text |
| environmental_effect | text | no | 'unknown'::text |
| environmental_notes | text | yes |  |
| cost_performance | text | yes |  |
| data_assurance_requirements | text | yes |  |
| limitations | text | yes |  |
| gap_next_step | text | yes |  |

## `app.sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| title | text | no |  |
| authors_publisher | text | yes |  |
| source_type | text | yes |  |
| edition_text | text | yes |  |
| publication_date | date | yes |  |
| publication_date_precision | text | no | 'unknown'::text |
| uri | text | yes |  |
| reference_note | text | yes |  |
| document_identifier | text | yes |  |
| is_public_source | boolean | no | false |
| redistribution_rights | text | no | 'not_assessed'::text |
| limitations | text | yes |  |
| review_state | text | no | 'to_confirm'::text |
| link_status | text | no | 'unchecked'::text |

## `app.stakeholder_assignment_organisations`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| assignment_id | uuid | no |  |
| organisation_id | uuid | no |  |
| match_basis | text | no |  |
| matched_text | text | no |  |

## `app.stakeholder_assignments`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| issue_id | uuid | yes |  |
| sub_issue_id | uuid | yes |  |
| role | text | no |  |
| candidate_text | text | no |  |
| engagement_status | text | yes |  |
| contribution | text | yes |  |
| source_note | text | yes |  |

## `app.stakeholder_intelligence`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| observed_on | date | yes |  |
| observation | text | no |  |
| attribution_restrictions | text | no |  |
| issue_ids | ARRAY(_uuid) | no | '{}'::uuid[] |
| confidence | text | yes |  |
| follow_up | text | yes |  |

## `app.sub_issue_lineage`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| legacy_sub_issue_id | uuid | no |  |
| active_sub_issue_id | uuid | no |  |
| label_27nov | text | yes |  |
| first_review | text | yes |  |
| final_code | text | yes |  |
| reasoning | text | yes |  |
| sources | text | yes |  |

## `app.sub_issue_sources`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| sub_issue_id | uuid | no |  |
| source_id | uuid | no |  |
| locator | text | yes |  |
| context | text | yes |  |

## `app.sub_issues`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no |  |
| code | text | no |  |
| parent_issue_id | uuid | no |  |
| lead_community_id | uuid | yes |  |
| title | text | no |  |
| success_criterion | text | yes |  |
| readiness | text | no | 'not_assessed'::text |
| maturity | text | no | 'not_assessed'::text |
| evidence_quality | ARRAY(_text) | no | '{}'::text[] |
| regulatory_status | text | no | 'not_assessed'::text |
| potential_contributors | text | yes |  |
| assessment_basis | text | yes |  |
| assessment_status | text | yes |  |
| proposed_next_action | text | yes |  |
| taxonomy_version | text | no | app.active_taxonomy() |
| full_test_code | text | yes |  |
| evidence_basis | text | yes |  |
| regulatory_status_text | text | yes |  |
| assessment_text | text | yes |  |
| source_urls | text | yes |  |
| legacy_ids_raw | text | yes |  |
| review_date | date | yes |  |

## `app.user_credentials`

| column | type | null | default |
|---|---|---|---|
| user_id | uuid | no |  |
| password_hash | text | no |  |
| updated_at | timestamptz | no | now() |

## `app.users`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| email | text | no |  |
| display_name | text | no |  |
| affiliation | text | yes |  |
| status | text | no | 'invited'::text |
| mfa_enabled | boolean | no | false |
| created_at | timestamptz | no | now() |

## `app.vocab_mappings`

| column | type | null | default |
|---|---|---|---|
| vocab | text | no |  |
| raw_value | text | no |  |
| code | text | no |  |
| note | text | yes |  |

## `app.vocab_terms`

| column | type | null | default |
|---|---|---|---|
| vocab | text | no |  |
| code | text | no |  |
| label | text | no |  |
| definition | text | yes |  |
| sort_order | integer | no | 0 |
| active | boolean | no | true |
| fill | text | yes |  |
| text_color | text | yes |  |

## `pub.release_items`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| release_id | uuid | no |  |
| item_type | text | no |  |
| item_code | text | no |  |
| title | text | no |  |
| body | jsonb | no | '{}'::jsonb |
| sort_order | integer | no | 0 |

## `pub.releases`

| column | type | null | default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| release_code | text | no |  |
| kind | text | no |  |
| title | text | no |  |
| summary | text | yes |  |
| as_of | date | no |  |
| published_at | timestamptz | no | now() |
| status | text | no | 'published'::text |
| withdrawn_at | timestamptz | yes |  |


## Migration 012 — workspaces (Oil & Gas / Coal)

| Table / column | Meaning |
|---|---|
| `app.workspaces(key, name, sort_order, issue_prefix, verdict_notes, briefing)` | `og` (Oil & Gas, issue codes `01`) and `coal` (Coal, issue codes `C01`); coal wording of each stage/verdict and the French summary |
| `workspace` on issues, sub_issues, sources, organisations, solutions, regulatory_precedents, pilots, evidence_items, investigation_actions, observations, review_months | Workspace of the record (default `og`); questions inherit their parent issue's workspace |
| `issues.active`, `issues.retired_note`, `sub_issues.active`, `sub_issues.retired_note` | Retired = moved to another workspace; kept as history, excluded from counts |
| `review_months` primary key `(workspace, period)` | Each workspace opens and closes its own months |
| `sub_issues.scope_text` | Coal "Scope" (instrument / setting) |
| `sources.issuer`, `sources.locator`, `sources.review_date` | Coal source fields |
| `observations.source_ids`, `organisations.source_ids`, `stakeholder_assignments.source_ids` | Register source IDs cited (text) |
| `solutions.evidence_type_text` | Coal "Evidence type" |
| `app.current_ws()` | Workspace selected for the current request (set by the application per transaction) |
| `app.next_issue_code(workspace)` | Next issue code in a workspace (`23`, `C19`) |


## Migration 013 — Commission acts

| Table | Meaning |
|---|---|
| `app.legal_instruments` | One instrument: code `IA-nnn`, workspace, title/object, `instrument_kind`, `text_status` (in_force / agreed_text / proposal / future_act), legal basis, version, authority, `status`, `scope_kind` (general / country_procedure / country_decision), country, due and effective dates, official URL, decision expected, notes, `parent_id` (empowering text) |
| `app.instrument_events` | Dated event of an instrument (proposal, agreement, consultation, parliament_position, council_adoption, adoption, oj_publication, entry_into_force, application, other) with `date_status` actual / planned / provisional, source URL, note |
| `app.instrument_deadlines` | Dated obligation set by an instrument (migration 018): `article`, `obligation`, `obligated_party` (importers / union_producers_importers / operators / commission / member_states / other), `deadline_date`, `previous_date` (only where the text states it), `recurrence`, `legal_status` (in_force / agreed_text / proposal), source URL, note; `short_title` (migration 020) labels the deadline rows of the back-planning chart. `deadline_date` may be empty (migration 021) for an obligation the text provides for without a date; undated deadlines are listed last and ignored by the back-planning |
| `app.removed_issues` | Issues removed by owner decision (migration 022): `workspace`, `code`, `title`, `reason`, `covered_by` (questions that now carry the content), `removed_on`. The importer skips these issues and every workbook row that depends on them; read-only for the application |
| `app.removed_questions` | Questions removed by owner decision (migration 023): `workspace`, `code` (active taxonomy), `legacy_codes` (v02 questions that only map to it, removed too), `title`, `reason`, `covered_by`, `removed_on`. The importer skips them (keys `v03|code` and the legacy codes). Migration 026 (D53) adds 15.03, and the former 15.02 and 19.03, whose codes are reused by new questions created on the platform (no import key, so the workbook never overwrites them) |
| `app.renumbered_questions` | Owner-approved renumbering (migration 023): `old_code`, `new_code`, `title`, `decided_on`, `applied_at` (set by the script once the codes, records and import keys have been moved) |
| `app.sub_issues.validation_route` | How the question moves from Candidate solutions to Under validation (migration 024): `to_confirm` (default), `pilot_test`, `commission_act`, `commission_guidance`, `authority_decision`, `standard`, `other`. Used by the year plan; not part of the workbook export |
| `app.question_deadlines` | Question ↔ regulatory deadline (migration 019): `sub_issue_id`, `deadline_id`, `rationale`; the record's review status says whether the link is proposed or validated. The back-planning uses the earliest linked deadline |
| `app.instrument_questions` | Instrument ↔ active question, with rationale |
| `app.commission_cases` | Anonymised case for the Commission: code `CASE-nnn`, question it can settle, description, status (proposed … answered / dropped), unfavourable outcome, data access |
| `app.instrument_cases` | Instrument ↔ case, with `evidence_state` evidence_available / missing_document / arbitration_requested |


## Migration 014 — single status scale

| Object | Meaning |
|---|---|
| `observations.readiness` | Status of the question for the month (vocab `readiness`: open, candidate_solutions, under_validation, partially_resolved, resolved); null = not assessed |
| `observations.impl_code` | Now optional (former implementation stage, kept for history) |
| `app.derive_readiness(stage, verdict)` | Conversion used for earlier reviews and imports without a status: the more prudent of stage (G→open, D/S→candidate, P→under validation, U→partially resolved, R→resolved) and verdict (N1→open, A2/T3→under validation, D4→partially resolved, E5→resolved) |


## Migration 017 — status from records

| Object | Meaning |
|---|---|
| `evidence_items.evidence_kind` | other / test_in_progress / demonstrated_result (used by the computed status) |
| `app.pilot_questions` | Pilot ↔ active question, with rationale |


## Migration 027 — change proposals and committee

| Object | Meaning |
|---|---|
| `app.change_proposals` | Proposal `CP-nnnn` on one `field` of a question or an issue (`other` = free suggestion): `base_value` when written, `proposed_value`, `rationale`, `sources`, `interest` declared, `minor`, `status` (pending / accepted / merged / rejected / withdrawn), author. `question_id` / `issue_id` become null if the target is deleted; `target_code` and `target_title` keep its name |
| `app.proposal_decisions` | Decision log, one row per decision: review month, `decision` (accepted / amended / merged / rejected / deferred), `reason`, `before_value`, `final_value`, `merged_into`, `fast_track` (minor, outside the meeting), `own_proposal` (decided by its author), who and when; `done_at` for accepted free suggestions |
| `app.proposal_opinions` | One opinion per committee member and proposal: `stance` (for / against / unsure), `comment`; visible to the committee only |
| `review_months.proposals_deadline`, `review_months.committee_date` | Calendar of the month (Paris dates) |
| `app.submit_proposal()`, `withdraw_proposal()`, `give_opinion()`, `decide_proposal()`, `mark_proposal_done()` | The only way to write these tables; they check rights. Rule violations use SQLSTATE `EUM01`, whose message is shown to the user |
| `app.proposal_fields(kind)`, `app.proposal_current(…)` | Fields that can be proposed; value now shown for a field |
| `app.month_decisions(period)` | Accepted changes of a month for the report: no author, no refused proposal |

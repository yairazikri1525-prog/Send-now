/**
 * Authenticated Firestore REST API v1 helper.
 * Used as an automatic fallback when Firebase Admin SDK runs in a container
 * without cross-project IAM permissions, executing requests under the caller's
 * verified Firebase ID Token so firestore.rules are strictly enforced.
 */

export const REST_DELETE_FIELD = Symbol("REST_DELETE_FIELD");

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  stringValue?: string;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeValue(item)),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === REST_DELETE_FIELD || v === undefined) continue;
      fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeValue(val: FirestoreValue | undefined): unknown {
  if (!val) return null;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return String(val.stringValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("arrayValue" in val) {
    return (val.arrayValue?.values || []).map((item) => decodeValue(item));
  }
  if ("mapValue" in val) {
    return decodeFields(val.mapValue?.fields);
  }
  return null;
}

function decodeFields(fields?: Record<string, FirestoreValue>): Record<string, any> {
  if (!fields) return {};
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    result[k] = decodeValue(v);
  }
  return result;
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const msg = String(e.message || "");
  return e.code === 7 || e.code === "7" || msg.includes("PERMISSION_DENIED") || msg.includes("insufficient permissions");
}

function getBaseDocsUrl(projectId: string, databaseId?: string): string {
  const dbId = databaseId || "(default)";
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

export async function getDocRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  docId: string,
  idToken: string
): Promise<Record<string, any> | null> {
  const url = `${getBaseDocsUrl(projectId, databaseId)}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }
  const json = (await res.json()) as { fields?: Record<string, FirestoreValue> };
  return decodeFields(json.fields);
}

export async function setDocRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  docId: string,
  data: Record<string, unknown>,
  idToken: string
): Promise<void> {
  const url = `${getBaseDocsUrl(projectId, databaseId)}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(docId)}`;
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === REST_DELETE_FIELD || v === undefined) continue;
    fields[k] = encodeValue(v);
  }

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }
}

export async function patchDocRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  docId: string,
  updates: Record<string, unknown>,
  idToken: string
): Promise<void> {
  const params = new URLSearchParams();
  const fields: Record<string, FirestoreValue> = {};

  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined) continue;
    params.append("updateMask.fieldPaths", k);
    if (v !== REST_DELETE_FIELD) {
      fields[k] = encodeValue(v);
    }
  }

  const url = `${getBaseDocsUrl(projectId, databaseId)}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(docId)}?${params.toString()}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }
}

export async function deleteDocRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  docId: string,
  idToken: string
): Promise<void> {
  const url = `${getBaseDocsUrl(projectId, databaseId)}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok && res.status !== 404) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }
}

export async function queryEqualRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  field: string,
  value: string,
  idToken: string,
  limit: number = 50
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const url = `${getBaseDocsUrl(projectId, databaseId)}:runQuery`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collectionPath }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: "EQUAL",
            value: encodeValue(value),
          },
        },
        limit,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }

  const rows = (await res.json()) as Array<{ document?: { name: string; fields?: Record<string, FirestoreValue> } }>;
  const out: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (!row.document) continue;
    const parts = row.document.name.split("/");
    const id = parts[parts.length - 1];
    out.push({ id, data: decodeFields(row.document.fields) });
  }
  return out;
}

export async function listCollectionRest(
  projectId: string,
  databaseId: string | undefined,
  collectionPath: string,
  idToken: string,
  pageSize: number = 100
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const url = `${getBaseDocsUrl(projectId, databaseId)}/${encodeURIComponent(collectionPath)}?pageSize=${pageSize}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`FIRESTORE_REST_${res.status}:${text.slice(0, 120)}`);
  }
  const json = (await res.json()) as {
    documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
  };
  return (json.documents || []).map((doc) => {
    const parts = doc.name.split("/");
    return {
      id: parts[parts.length - 1],
      data: decodeFields(doc.fields),
    };
  });
}

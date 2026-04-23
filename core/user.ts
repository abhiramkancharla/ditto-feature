import { supabase } from "./supabase.js";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue }
  | JsonValue[];

export type UserRow = {
  id: number;
  created_at: string;
  number: string | null;
  interests: JsonValue | null;
  feedback: string | null;
  matched: string | null;
  state: string | null;
};

type CreateUserInput = {
  number?: string | null;
  interests?: unknown;
  feedback?: unknown;
  matched?: string | null;
  state?: string | null;
};

function ensureJsonValue(value: unknown, fieldName: string): value is JsonValue {
  if (value === null) {
    return true;
  }

  const valueType = typeof value;

  if (valueType === "string" || valueType === "number" || valueType === "boolean") {
    return true;
  }

  if (Array.isArray(value)) {
    return value.every((item) => ensureJsonValue(item, fieldName));
  }

  if (valueType === "object") {
    return Object.values(value as Record<string, unknown>).every((item) =>
      ensureJsonValue(item, fieldName),
    );
  }

  throw new Error(
    `Invalid JSON value for "${fieldName}". Unsupported type: ${valueType}.`,
  );
}

function parseJsonField(value: unknown, fieldName: string): JsonValue | null {
  if (value === undefined || value === null) {
    return null;
  }

  let parsedValue: unknown = value;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    try {
      parsedValue = JSON.parse(trimmed);
    } catch {
      throw new Error(`Invalid JSON string passed to "${fieldName}".`);
    }
  }

  if (!ensureJsonValue(parsedValue, fieldName)) {
    throw new Error(`Invalid JSON value passed to "${fieldName}".`);
  }

  return parsedValue;
}

async function updateUserFields(
  phoneNumber: string,
  updates: Partial<Pick<UserRow, "number" | "interests" | "feedback" | "matched" | "state">>,
): Promise<UserRow> {
  const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);

  const { data, error } = await supabase
    .from("users_db")
    .update(updates)
    .eq("number", normalizedPhoneNumber)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to update user with number "${normalizedPhoneNumber}": ${error.message}`);
  }

  return data as UserRow;
}

function normalizePhoneNumber(phoneNumber: string): string {
  const normalized = phoneNumber.trim();
  if (!normalized) {
    throw new Error("Phone number is required.");
  }

  return normalized;
}

export async function getUserByPhoneNumber(phoneNumber: string): Promise<UserRow> {
  const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);

  const { data, error } = await supabase
    .from("users_db")
    .select("*")
    .eq("number", normalizedPhoneNumber)
    .single();

  if (error) {
    throw new Error(`Failed to fetch user with number "${normalizedPhoneNumber}": ${error.message}`);
  }

  return data as UserRow;
}

export async function createUser(input: CreateUserInput = {}): Promise<UserRow> {
  const payload = {
    number: input.number ?? null,
    interests: parseJsonField(input.interests, "interests"),
    feedback: parseJsonField(input.feedback, "feedback"),
    matched: input.matched ?? null,
    state: input.state ?? null,
  };

  const { data, error } = await supabase
    .from("users_db")
    .insert(payload)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create user: ${error.message}`);
  }

  return data as UserRow;
}

export async function updateUserNumber(
  phoneNumber: string,
  newPhoneNumber: string | null,
): Promise<UserRow> {
  return updateUserFields(phoneNumber, { number: newPhoneNumber });
}

export async function updateUserInterests(phoneNumber: string, interests: unknown): Promise<UserRow> {
  return updateUserFields(phoneNumber, { interests: parseJsonField(interests, "interests") });
}

export async function updateUserFeedback(phoneNumber: string, feedback: string): Promise<UserRow> {
  return updateUserFields(phoneNumber, {feedback});
}

export async function updateUserMatched(phoneNumber: string, matched: string | null): Promise<UserRow> {
  return updateUserFields(phoneNumber, { matched });
}

export async function updateUserState(phoneNumber: string, state: string | null): Promise<UserRow> {
  return updateUserFields(phoneNumber, { state });
}

export async function getUserByNumber(phoneNumber: string): Promise<UserRow> {
  const user = await getUserByPhoneNumber(phoneNumber);
  return user;
}

export async function getUserInterests(phoneNumber: string): Promise<JsonValue | null> {
  const user = await getUserByPhoneNumber(phoneNumber);
  return user.interests;
}

export async function getUserFeedback(phoneNumber: string): Promise<JsonValue | null> {
  const user = await getUserByPhoneNumber(phoneNumber);
  return user.feedback;
}

export async function getUserState(phoneNumber: string): Promise<string | null> {
    const user = await getUserByPhoneNumber(phoneNumber);
    return user.state;
  }

export async function getUserMatched(phoneNumber: string): Promise<string | null> {
  const user = await getUserByPhoneNumber(phoneNumber);
  return user.matched;
}

export async function userExistsByPhoneNumber(phoneNumber: string): Promise<boolean> {
  const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);

  const { count, error } = await supabase
    .from("users_db")
    .select("id", { count: "exact", head: true })
    .eq("number", normalizedPhoneNumber)
    .limit(1);

  if (error) {
    throw new Error(
      `Failed to check if user exists for number "${normalizedPhoneNumber}": ${error.message}`,
    );
  }

  return (count ?? 0) > 0;
}

export async function getAllUsers(): Promise<UserRow[]> {
  const { data, error } = await supabase.from("users_db").select("*");

  if (error) {
    throw new Error(`Failed to fetch users: ${error.message}`);
  }

  return (data ?? []) as UserRow[];
}

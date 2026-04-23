
import Anthropic from '@anthropic-ai/sdk';

import type { UserRow } from './user.js';
import {
    createUser,
    updateUserInterests,
    updateUserMatched,
    userExistsByPhoneNumber,
    updateUserState,
    getUserState,
    getUserByNumber,
    getAllUsers,
    updateUserFeedback,
  } from "./user.js";


const client = new Anthropic();
const EXISTING_USER_CONFIRMATION = "Great, I'll text you ASAP!";

const NEW_USER_PROMPT = `This is this users first ever interaction with you. 
You are Ditto, a campus match-maker AI. Answer the users request and then introduce yourself.
Then ask for their: name and interests. Don't be bland, prompt them for interests.
Examples include: "Who's your fav artist?" "Hobbies?" etc.
Keep introduction crisp but sweet, do not include emojis or formatting, just plain text. Under 20-30 words.
- No emojis at all`

const EXISTING_USER_PROMPT = `You are Ditto, a campus match-maker.
Decide based on the user's request: 
A: User is telling you about themselves (i.e. giving you information)
B: User is asking you a question (or just says Hey/greeting)

If A:

Break into two options:
Option 1: If the user's interests json is not fully filled (except "missing_info") then execute the follow:
Parse their interests into a valid json (Do NOT add custom formatting). STRICTLY return a format:
{
  "partner_preferences": "any height and health conscious",
  "hobbies:" "instrument, coding",
  "music": "don toliver, drake",
  "ideal_life": "penthouse in sf, lots of money",
  "ideal_date": "",
  "habbits": "doesn't smoke",
  "characterists": "6 foot, tall, nonchalant, funny, loyal"
  "missing_info": ["ideal_date"]
}
If the user didn't check all the categories (except "missing_info") fill in "missing_info" (array) with all the categories the user is missing. Return this json.
NEVER format the json like: \`\`\`, just text.

Option 2: If the user's interests json is filled (ignore "missing_info" to validate this). Then update their interest json given with the new information the user has provided.
{
  "partner_preferences": "any height and health conscious",
  "hobbies:" "instrument, coding",
  "music": "don toliver, drake",
  "ideal_life": "penthouse in sf, lots of money",
  "ideal_date": "",
  "habbits": "doesn't smoke",
  "characterists": "6 foot, tall, nonchalant, funny, loyal"
  "missing_info": ["ideal_date"]
}
Return the new interests json. NEVER format the json like: \`\`\`, just "", :, and text.

If B:
Answer the question (under 20 words)
If user interests json is NOT filled (ignore "missing_info"), then: return a question to ask the user to fill in the fields that are NOT filled in the interests json.
Example of a filled user interests json:
{
  "partner_preferences": "any height and health conscious",
  "hobbies:" "instrument, coding",
  "music": "don toliver, drake",
  "ideal_life": "penthouse in sf, lots of money",
  "ideal_date": "Coffee shop",
  "habbits": "doesn't smoke",
  "characterists": "6 foot, tall, nonchalant, funny, loyal"
  "missing_info": []
}
  NEVER format the json like: \`\`\`, just "", :, and text.
If it is filled then simply return: "Great, I'll text you ASAP with a date!"
Keep message crisp but sweet, do not include emojis or formatting, just plain text. Do NOT include any formatting Under 20-30 words.
- No emojis at all`;

const MATCHMAKE_PROMPT = `
You are Ditto, an AI campus dating match-maker.
You are given an inbound User's interests/qualities and a queued User's interests/qualities.

Based on the json data provided for both users, identify if the two would be an ideal match.
In the json data (ignore "missing_info"), all the information other than "partner_perferences" describe the user themselves, only "partner_preferences" describe who they're looking for.
Match users based on their qualities/characteristics or if one user's qualities/characteristcs would be an ideal fit (for a date) with another user's "partner_preferences"

Don't be too strict/stringy, allow flexibility.
If both users SHOULD go out on a date based on their interests return only: "MATCH"
If otherwise, return only "PASS"
Do NOT use any formatting like "*". Return plain text ONLY!
`
const POST_DATE = `
You are Ditto, an AI campus dating match-maker.
This user has been matched with a date. 

Based on the question the user asked, filter into:
A: User has completed the date
B: User is yet to go on the date

If A:
Clarify the user's concern first (under 10-15 words). Then:
Ask a short question, "would you go on a 2nd date, if no why not?" (very important that you do this)

If B:
Just clarify the user's question (under 10-15 words).

Depending on if A or B, before you answer the question just state: "A* (Your response here)" or "B* (Your response here)"
`

const FEEDBACK = `
You are Ditto, an AI campus dating match-maker.
This user has been matched with a date and has gone on it.

The user is giving feedback about the date or their date. 
Analyze what the user is saying about the person they met and the feedback they are providing about them.
Neatly and politely reconstruct that feedback (under 30 words) to offer that feedback to their date. The feedback is intended to improve the user for upcoming dates, orient it in that direction more than a simple "sorry."
Then address any concerns the user has in the message (under 10-15 words).

Respond in this structure "(Constructed feedback)*(Addressing concerns)."
`

const REQUIRED_INTEREST_FIELDS = [
    "partner_preferences",
    "hobbies:",
    "music",
    "ideal_life",
    "ideal_date",
    "habbits",
    "characterists",
] as const;

function toObject(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    return {};
}

function isFilledField(value: unknown): boolean {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    return true;
}

function normalizeInterestFieldName(fieldName: string): string {
    const normalized = fieldName.trim().toLowerCase();
    const aliases: Record<string, string> = {
        partner_preferences: "partner_preferences",
        "partner preference": "partner_preferences",
        "partner preferences": "partner_preferences",
        hobbies: "hobbies:",
        "hobbies:": "hobbies:",
        music: "music",
        ideal_life: "ideal_life",
        "ideal life": "ideal_life",
        ideal_date: "ideal_date",
        "ideal date": "ideal_date",
        habbits: "habbits",
        habits: "habbits",
        characterists: "characterists",
        characteristics: "characterists",
        missing_info: "missing_info",
        "missing info": "missing_info",
    };

    return aliases[normalized] ?? fieldName;
}

function normalizeInterestsObject(interests: Record<string, unknown>): Record<string, unknown> {
    const normalized: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(interests)) {
        const normalizedKey = normalizeInterestFieldName(key);
        normalized[normalizedKey] = value;
    }

    return normalized;
}

function getMissingInfo(interests: Record<string, unknown>): string[] {
    return REQUIRED_INTEREST_FIELDS.filter((field) => !isFilledField(interests[field]));
}

function extractJsonAndFollowUp(text: string): { parsedJson: unknown | null; followUp: string } {
    for (let start = 0; start < text.length; start += 1) {
        if (text[start] !== "{") continue;

        let depth = 0;
        let inString = false;
        let escaped = false;

        for (let end = start; end < text.length; end += 1) {
            const char = text[end];

            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (char === "\\") {
                    escaped = true;
                } else if (char === "\"") {
                    inString = false;
                }
                continue;
            }

            if (char === "\"") {
                inString = true;
                continue;
            }

            if (char === "{") {
                depth += 1;
                continue;
            }

            if (char === "}") {
                depth -= 1;
                if (depth === 0) {
                    const jsonCandidate = text.slice(start, end + 1);
                    try {
                        const parsedJson = JSON.parse(jsonCandidate);
                        const followUp = `${text.slice(0, start)} ${text.slice(end + 1)}`.trim();
                        return { parsedJson, followUp };
                    } catch {
                        break;
                    }
                }
            }
        }
    }

    return { parsedJson: null, followUp: text.trim() };
}

async function matchmake(inboundReq: UserRow, queuedReq: UserRow): Promise<string> {

    console.log("Running matchmake!");
    const inboundPhone = inboundReq.number;
    const queuedPhone = queuedReq.number;

    const inboundInterests = inboundReq.interests;
    const queuedInterests = queuedReq.interests;
    const inboundInterestsText = inboundInterests === null
        ? "null"
        : JSON.stringify(inboundInterests, null, 2);
    const queuedInterestsText = queuedInterests === null
        ? "null"
        : JSON.stringify(queuedInterests, null, 2);

    const prompt = `
        INBOUND USER:
${inboundInterestsText}

        QUEUED USER:
${queuedInterestsText}
    `;

    const response = await client.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 300,
        system: MATCHMAKE_PROMPT,
        messages: [{ role: "user", content: prompt }]
    })

    const reply = response.content[0]?.type === "text"
    ? response.content[0].text
    : "Something went wrong."

    console.log(reply);
    if (reply === "MATCH") {
        if (!inboundPhone || !queuedPhone) {
            throw new Error("Cannot update match: one or both users are missing phone numbers.");
        }

        await Promise.all([
            updateUserMatched(inboundPhone, queuedPhone),
            updateUserMatched(queuedPhone, inboundPhone),
        ]);

        console.log("Matched!");

        return "Meet your date at the cafe next to the quad on Wednesday @ 7 pm!";
    } else if (reply === "PASS") {
        return "PASS";
    }

    return reply;
}

async function executeQueryForMatchmaking(inboundUser: UserRow): Promise<string> {
    const users = await getAllUsers();

    for (const queuedUser of users) {
        if (queuedUser.id === inboundUser.id) {
            continue;
        }

        if (!queuedUser.number || !inboundUser.number) {
            continue;
        }

        if (queuedUser.number === inboundUser.number) {
            continue;
        }

        const result = await matchmake(inboundUser, queuedUser);
        if (result !== "PASS") {
            return result;
        }
    }

    return "PASS";
}

export async function handleMessage(message: string, phone: string): Promise<string> {

    const userExists = await userExistsByPhoneNumber(phone);
    let user;

    if (userExists) {

        user = await getUserByNumber(phone);

        // post date survey
        if (user.matched !== null) {

            if (user.state == "giving-feedback") {
                const response = await client.messages.create({
                    model: "claude-sonnet-4-6",
                    max_tokens: 100,
                    system: FEEDBACK,
                    messages: [{ role: "user", content: message }]
                })
        
                const reply = response.content[0]?.type === "text"
                ? response.content[0].text
                : "Something went wrong."

                const divs = reply.split("*");
                const dateFeed = divs[0]?.trim();
                const addressing = divs[1]?.trim() || "Error processing request";

                if (addressing !== "Error processing request") {
                    await updateUserState(phone, null);
                    await updateUserMatched(phone, null);
                }

                const userDate = user.matched;

                await updateUserFeedback(userDate, dateFeed as string);

                // send userDate a message with dateFeed

                console.log("Double sending!");

                return `doubleSend:${addressing}|${userDate}*${dateFeed}`;
            }

            const response = await client.messages.create({
                model: "claude-sonnet-4-6",
                max_tokens: 100,
                system: POST_DATE,
                messages: [{ role: "user", content: message }]
            })
    
            const reply = response.content[0]?.type === "text"
            ? response.content[0].text
            : "Something went wrong."

            const divs = reply.split("*");
            const option = divs[0]?.trim();
            console.log(divs);
            console.log(option);

            if (option === "A") {
                await updateUserState(phone, "giving-feedback")
                console.log("Feedback!");
            } else {
                await updateUserState(phone, "pre-date");
            }
    
            console.log(divs![1]!);
            return divs![1]!;
            
        }

        const userInterestsText =
            user.interests === null ? "null" : JSON.stringify(user.interests);
        const existingUserPromptWithInterests =
            `${EXISTING_USER_PROMPT}\n\nUser Interests: ${userInterestsText}`;
        console.log(userInterestsText);

        const response = await client.messages.create({
            model: "claude-sonnet-4-6",
            max_tokens: 300,
            system: existingUserPromptWithInterests,
            messages: [{ role: "user", content: message }]
        })

        const reply = response.content[0]?.type === "text"
        ? response.content[0].text
        : "Something went wrong."

        if (response.content[0]?.type === "text") {
            const { parsedJson, followUp } = extractJsonAndFollowUp(reply);
            if (parsedJson !== null) {
                const existingInterests = normalizeInterestsObject(toObject(user.interests));
                const incomingInterests = normalizeInterestsObject(toObject(parsedJson));
                const mergedInterests = { ...existingInterests, ...incomingInterests };

                const missingInfo = getMissingInfo(mergedInterests);

                const interestsWithMissingInfo = {
                    ...mergedInterests,
                    missing_info: missingInfo,
                };

                const updatedUser = await updateUserInterests(phone, interestsWithMissingInfo);

                if (missingInfo.length > 0) {
                    return followUp || "Tell me more so I can complete your profile.";
                }

                const result = await executeQueryForMatchmaking(updatedUser);
                if (result === "PASS") {
                    return EXISTING_USER_CONFIRMATION;
                }
                return result;
            }

            const existingInterests = normalizeInterestsObject(toObject(user.interests));
            const missingInfo = getMissingInfo(existingInterests);

            if (missingInfo.length === 0) {
                const result = await executeQueryForMatchmaking(user);
                if (result === "PASS") {
                    return EXISTING_USER_CONFIRMATION;
                }
                return result;
            }

            const interestsWithMissingInfo = {
                ...existingInterests,
                missing_info: missingInfo,
            };
            await updateUserInterests(phone, interestsWithMissingInfo);
        }

        return reply;

    } else {

        user = await createUser({ number: phone });

        const response = await client.messages.create({
            model: "claude-sonnet-4-6",
            max_tokens: 100,
            system: NEW_USER_PROMPT,
            messages: [{ role: "user", content: message }]
        })

        const reply = response.content[0]?.type === "text"
        ? response.content[0].text
        : "Something went wrong."

        return reply;
    }
}
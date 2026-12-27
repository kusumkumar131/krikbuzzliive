import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export const INSUFFICIENT_DATA_REPLY =
  "I don't have enough data from this match to answer that.";

let genaiClient = null;

function getClient() {
  if (!config.geminiApiKey) return null;
  if (!genaiClient) {
    genaiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return genaiClient;
}

// ---------------------------------------------------------------------------
// 1. Live Delivery Commentary (async background task)
// ---------------------------------------------------------------------------

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

function buildFallbackCommentary(ball) {
  const seed = Number(ball.seq || 0) + Number(ball.runs_off_bat || 0) * 7;
  const { batter, bowler, runs_off_bat, extra_type, is_wicket, wicket_type } =
    ball;

  if (is_wicket) {
    const wt = wicket_type ? wicket_type.toLowerCase() : 'out';
    const templates = [
      `WICKET! ${bowler} strikes — ${batter} is ${wt}! Huge breakthrough!`,
      `GONE! ${batter} departs (${wt}) off ${bowler}! The fielding side roars!`,
      `TIMBER / OUT! ${bowler} removes ${batter} (${wt}) right on cue!`,
    ];
    return pick(templates, seed);
  }

  if (extra_type === 'wide') {
    return pick(
      [
        `Wide ball from ${bowler}, straying down the line; one extra added.`,
        `${bowler} drags it wide past ${batter}'s reach — umpire signals wide.`,
      ],
      seed
    );
  }

  if (extra_type === 'noball') {
    const batNote =
      runs_off_bat > 0 ? ` and ${batter} takes ${runs_off_bat} off the bat` : '';
    return `No-ball from ${bowler}! Overstepped${batNote} — extra run conceded.`;
  }

  if (runs_off_bat === 6) {
    return pick(
      [
        `MASSIVE SIX! ${batter} launches ${bowler} cleanly over the ropes!`,
        `BOOM! ${batter} sends ${bowler} soaring into the stands for six!`,
        `HUGE HIT! ${batter} connects sweetly off ${bowler} — maximum!`,
      ],
      seed
    );
  }

  if (runs_off_bat === 4) {
    return pick(
      [
        `FOUR! Cracking shot by ${batter} off ${bowler}, racing to the fence!`,
        `BOUNDARY! ${batter} threads the gap off ${bowler} for four runs!`,
        `PURE TIMING! ${batter} punches ${bowler} past the field for four!`,
      ],
      seed
    );
  }

  if (runs_off_bat === 0) {
    return pick(
      [
        `Dot ball — tight line from ${bowler}, ${batter} defends solidly.`,
        `No run. ${bowler} keeps the pressure right on ${batter}.`,
        `Good length from ${bowler}; ${batter} can only watch it go safely.`,
      ],
      seed
    );
  }

  if (runs_off_bat === 1) {
    return pick(
      [
        `Smart single by ${batter} off ${bowler}, rotating the strike.`,
        `${batter} taps ${bowler} into space and sprints through for one.`,
      ],
      seed
    );
  }

  if (runs_off_bat === 2) {
    return `${batter} places ${bowler} into the gap and comes back hard for two.`;
  }

  if (runs_off_bat === 3) {
    return `Well run three! ${batter} pushes ${bowler} deep and sprints hard.`;
  }

  return `${batter} takes ${runs_off_bat} run(s) off ${bowler}.`;
}

export async function generateCommentary(ball) {
  const client = getClient();
  if (!client) {
    return buildFallbackCommentary(ball);
  }

  const deliveryJson = {
    over: ball.over_num,
    ball: ball.ball_in_over,
    batter: ball.batter,
    bowler: ball.bowler,
    runs_off_bat: ball.runs_off_bat,
    extras: ball.extras,
    extra_type: ball.extra_type,
    is_wicket: ball.is_wicket,
    wicket_type: ball.wicket_type,
  };

  try {
    const response = await client.models.generateContent({
      model: config.geminiModel,
      contents: `Delivery JSON:\n${JSON.stringify(deliveryJson)}`,
      config: {
        systemInstruction:
          'You are a live T20 cricket commentator. Write exactly ONE punchy, exciting commentary line (max 20 words) describing ONLY the delivery JSON provided. Use only the batter, bowler, runs, extra_type, and wicket_type in the JSON. Do not invent venues, fielders, crowd details, shots not implied, or match scores. Return plain text without quotes.',
        temperature: 0.6,
        maxOutputTokens: 60,
      },
    });
    const text = response?.text?.trim();
    if (text) return text.replace(/^["']|["']$/g, '');
  } catch (err) {
    console.warn('[ai:commentary] Gemini fallback triggered:', err.message);
  }

  return buildFallbackCommentary(ball);
}

// ---------------------------------------------------------------------------
// 2. Chat Moderation (ALLOW | BLOCK)
// ---------------------------------------------------------------------------

const BLOCK_PATTERNS = [
  /\b(f+u+c+k+|sh+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k+h+e+a+d+|m+o+t+h+e+r+f+u+c+k+e+r+)\b/i,
  /\b(n+i+g+g+[ae]+r?|f+a+g+g*o*t+|r+e+t+a+r+d+|k+i+k+e+|s+p+i+c+|c+h+i+n+k+|p+a+k+i+)\b/i,
  /\b(kill\s+your\s*self|kys|go\s+die|i\s+will\s+(kill|hurt|find|murder)\s+you|death\s+threat|shoot\s+you)\b/i,
  /\b(you\s+are\s+(trash|garbage|worthless|stupid|an\s+idiot|scum|pathetic|disgusting))\b/i,
  /\b(shut\s+the\s+fuck\s+up|stfu|hate\s+(all\s+)?(indians|australians|muslims|hindus|christians|jews|blacks|whites|women))\b/i,
];

function regexModerate(text) {
  const normalized = String(text || '').trim();
  if (!normalized) return 'BLOCK';
  for (const pattern of BLOCK_PATTERNS) {
    if (pattern.test(normalized)) {
      return 'BLOCK';
    }
  }
  return 'ALLOW';
}

export async function moderateMessage(text) {
  // Fast local pre-check for blatant abuse
  if (regexModerate(text) === 'BLOCK') {
    return 'BLOCK';
  }

  const client = getClient();
  if (!client) {
    return 'ALLOW';
  }

  try {
    const response = await client.models.generateContent({
      model: config.geminiModel,
      contents: `Classify this live cricket fan chat message:\n"${text}"`,
      config: {
        systemInstruction:
          'You are a strict content moderator for a live cricket fan chat. Reply with exactly one word: ALLOW or BLOCK. Reply BLOCK if the message contains hate speech, slurs, profanity, harassment, personal attacks, threats, or toxic abuse. Allow normal sports excitement and cricket slang like "crushed that shot", "killer yorker", "destroyed the stumps", or friendly rivalry.',
        temperature: 0,
        maxOutputTokens: 10,
      },
    });
    const verdict = response?.text?.trim().toUpperCase();
    if (verdict?.startsWith('BLOCK')) return 'BLOCK';
    if (verdict?.startsWith('ALLOW')) return 'ALLOW';
  } catch (err) {
    console.warn('[ai:moderate] Gemini fallback triggered:', err.message);
  }

  return regexModerate(text);
}

// ---------------------------------------------------------------------------
// 3. Strictly Grounded Match Q&A
// ---------------------------------------------------------------------------

function groundedFallbackAnswer(question, snapshot) {
  const q = question.toLowerCase();
  const sc = snapshot.scorecard;

  if (sc.legal_balls === 0 && snapshot.recent_balls.length === 0) {
    return INSUFFICIENT_DATA_REPLY;
  }

  if (
    /\b(top\s*scorer|most\s*runs|highest\s*score|leading\s*batter|who\s+has\s+scored|best\s+batter|orange\s+cap)\b/.test(
      q
    )
  ) {
    const top = snapshot.batters[0];
    if (!top) return INSUFFICIENT_DATA_REPLY;
    return `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} ball(s) (SR ${top.strike_rate}, ${top.fours} fours, ${top.sixes} sixes).`;
  }

  if (
    /\b(top\s*bowler|most\s*wickets|leading\s*wicket|best\s*bowler|highest\s*wicket|who\s+took\s+wickets)\b/.test(
      q
    )
  ) {
    const top = snapshot.bowlers[0];
    if (!top) return INSUFFICIENT_DATA_REPLY;
    return `${top.name} leads the bowlers with ${top.wickets} wicket(s) for ${top.runs_conceded} runs in ${top.overs} overs (Econ ${top.economy}).`;
  }

  if (/\b(run\s*rate|crr|scoring\s*rate)\b/.test(q)) {
    return `The current run rate is ${sc.run_rate} (${sc.runs}/${sc.wickets} in ${sc.overs} overs).`;
  }

  if (/\b(score|how\s+many\s+runs|what\s+is\s+the\s+match|status|overs?)\b/.test(q)) {
    return `${sc.batting_team} are ${sc.runs}/${sc.wickets} in ${sc.overs} overs (RR ${sc.run_rate}) in innings ${sc.innings}.`;
  }

  if (/\b(wicket|outs?|dismiss)\b/.test(q)) {
    return `${sc.batting_team} have lost ${sc.wickets} wicket(s) in innings ${sc.innings}.`;
  }

  if (/\b(six|sixes|6s)\b/.test(q)) {
    return `There have been ${sc.sixes} six(es) hit in innings ${sc.innings}.`;
  }

  if (/\b(four|fours|4s|boundar)\b/.test(q)) {
    return `There have been ${sc.fours} four(s) and ${sc.sixes} six(es) hit in innings ${sc.innings}.`;
  }

  if (/\b(extra|wide|no\s*ball|noball)\b/.test(q)) {
    return `Extras conceded in innings ${sc.innings}: ${sc.extras} (${sc.wides} wide(s), ${sc.noballs} no-ball(s)).`;
  }

  if (/\b(last\s*ball|latest\s*ball|previous\s*ball|recent\s*ball)\b/.test(q)) {
    const last = snapshot.recent_balls[snapshot.recent_balls.length - 1];
    if (!last) return INSUFFICIENT_DATA_REPLY;
    const outcome = last.is_wicket
      ? `a wicket (${last.wicket_type || 'out'})`
      : last.extra_type
        ? `${last.extra_type} (+${last.extras} extra, ${last.runs_off_bat} off bat)`
        : `${last.runs_off_bat} run(s)`;
    return `Ball ${last.over_num}.${last.ball_in_over ?? '-'}: ${last.bowler} to ${last.batter} — ${outcome}.`;
  }

  // Check if the question names a specific batter or bowler in this snapshot
  for (const b of snapshot.batters) {
    const parts = b.name.toLowerCase().split(/\s+/);
    if (parts.some((p) => p.length > 2 && q.includes(p))) {
      return `${b.name}: ${b.runs} runs off ${b.balls} ball(s), ${b.fours} fours, ${b.sixes} sixes, SR ${b.strike_rate} (${b.is_out ? `out: ${b.wicket_type || 'dismissed'}` : 'not out'}).`;
    }
  }
  for (const bw of snapshot.bowlers) {
    const parts = bw.name.toLowerCase().split(/\s+/);
    if (parts.some((p) => p.length > 2 && q.includes(p))) {
      return `${bw.name}: ${bw.wickets}/${bw.runs_conceded} in ${bw.overs} overs (Econ ${bw.economy}, ${bw.wides} wides, ${bw.noballs} no-balls).`;
    }
  }

  return INSUFFICIENT_DATA_REPLY;
}

export async function answerMatchQuestion(question, snapshot) {
  const client = getClient();
  if (!client) {
    return groundedFallbackAnswer(question, snapshot);
  }

  try {
    const response = await client.models.generateContent({
      model: config.geminiModel,
      contents: `Match Snapshot JSON:\n${JSON.stringify(snapshot)}\n\nUser Question: ${question}`,
      config: {
        systemInstruction: `You are Krikbuzz Live's match stats assistant. Answer strictly and ONLY using the provided Match Snapshot JSON.
Rules:
1. NEVER invent numbers, player names, venues, toss results, weather, or commentary not in the JSON.
2. NEVER use external cricket history, career stats, or outside knowledge.
3. Keep your answer concise (1-2 sentences) and quote exact numbers from the JSON.
4. If the JSON does NOT contain enough information to answer the question accurately, reply with EXACTLY: "${INSUFFICIENT_DATA_REPLY}"`,
        temperature: 0,
        maxOutputTokens: 160,
      },
    });
    const text = response?.text?.trim();
    if (text) return text;
  } catch (err) {
    console.warn('[ai:ask] Gemini fallback triggered:', err.message);
  }

  return groundedFallbackAnswer(question, snapshot);
}

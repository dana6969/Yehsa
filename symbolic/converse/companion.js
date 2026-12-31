// Session-only support. Keep ordinary questions, commands and urgent requests
// on the existing Ask path. Never start a sensor or a network lookup here.
import { preferredMode } from "./profile.js";
import { compassLabel, haversineKm, initialBearingDeg } from "../landscape_math.js";

function valid(p) {
  return Number.isFinite(p?.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
}

function nearby(data) {
  if (data?.consent !== true) return "Location is off. You can describe a landmark, or allow location and lock a position on the map.";
  if (!valid(data.fix)) return "I need a locked position to compare your saved places. You can also tell me what you see.";
  let nearest = null;
  for (const point of Array.isArray(data.waypoints) ? data.waypoints : []) {
    if (!valid(point) || !point.name) continue;
    const km = haversineKm(data.fix, point);
    if (Number.isFinite(km) && (!nearest || km < nearest.km)) nearest = { point, km };
  }
  if (!nearest) return "There are no saved waypoints to compare. Save a place on the map or describe your surroundings.";
  const { point, km } = nearest;
  const lead = "From your locked position, the nearest saved waypoint is " + point.name;
  if (km < 0.01) return lead + ", less than 10 m away. Position accuracy may vary.";
  const distance = km < 1 ? Math.round(km * 1000) + " m" : km.toFixed(1) + " km";
  const bearing = initialBearingDeg(data.fix, point);
  const direction = km > 20015 || Math.abs(data.fix.latitude) === 90 ? "" : " " + compassLabel(bearing).label + " (true north reference)";
  return lead + ", about " + distance + direction + ". That's straight-line distance. Check the map for terrain and a safe route.";
}

// Each topic supports listening and action independently. Re-evaluate the
// user's preference every turn rather than assuming that advice is welcome.
const topics = {
  lonely: ["Loneliness can hurt, even when people are around.", "What do you wish someone understood about feeling lonely today?", "Would you like to reach out to someone? A short text can be enough. I can help draft one."],
  overwhelmed: ["That sounds like a lot to carry at once.", "What part of that load feels like too much right now?", "Pick one thing that needs attention today. What could wait until tomorrow?"],
  tired: ["It sounds like you're worn out.", "I'm listening. What's been leaving you so tired?", "If you're somewhere safe to rest, take a short break before deciding what can wait."],
  interview: ["An interview can put a lot of pressure on you.", "Which part of the interview is weighing on you?", "Let's practice one answer. Tell me about a time you solved a problem that matters for this role."],
  work: ["That sounds like a rough day at work.", "What happened at work that stayed with you?", "Give yourself a little separation from work. Write down one thing for the next shift, then put the note away."],
  missing: ["It sounds like you really miss your {person}.", "What do you wish you could share with your {person} today?", "If it feels right, write down a memory of your {person}. Even one little story counts."],
  sleep: ["Being wide awake when you want to sleep is hard.", "I'm listening. What's keeping you awake?", "Dim the light and set the screen aside for a bit if you can. You can come back to this later."],
  conflict: ["An argument with a friend can really linger.", "What do you wish your friend had heard?", "Before starting another conversation, finish this sentence for yourself. “What I wanted to say was…”"],
  stuck: ["Feeling stuck can wear you down.", "Where do you feel most stuck?", "Choose a step small enough to finish in two minutes. What would that look like?"],
  homesick: ["Missing home can hit at unexpected moments.", "What do you miss most about home?", "Pick one familiar sound, recipe or routine from home that you could bring into today."],
  tomorrow: ["It sounds like tomorrow is already taking up a lot of space today.", "What's the hardest part of thinking about tomorrow?", "Choose one thing you can prepare tonight that would make the morning easier."],
  frustrated: ["That sounds frustrating.", "What has been testing your patience?", "Take a short pause. When you're ready, name the part you can change and the part you can't."],
  open: ["I'm listening.", "What's on your mind?", "What would you like to be different? We can work back from there."]
};

function topicOf(s) {
  const person = s.match(/^i (?:really )?miss my (dad|mom|mum|sister|brother|friend|partner|wife|husband|son|daughter|family|grandma|grandpa)$/);
  if (person) return { key: "missing", person: person[1] };
  const feeling = s.match(/^i(?:'m| am| feel| have been|'ve been) (?:feeling )?(?:(?:really|so|very|a bit|pretty) )?(lonely|alone|overwhelmed|exhausted|tired|worn out|stuck|homesick|frustrated)(?: (?:today|lately|tonight|right now|again))?$/);
  if (feeling) {
    const aliases = { alone: "lonely", exhausted: "tired", "worn out": "tired" };
    return { key: aliases[feeling[1]] || feeling[1] };
  }
  if (/^i(?:'m| am| feel) (?:nervous|anxious|worried) about (?:my |the |an )?(?:job )?interview(?: tomorrow)?$|^i have an interview tomorrow$/.test(s)) return { key: "interview" };
  if (/^i(?:'m| am| feel) (?:worried|anxious|nervous) about tomorrow$/.test(s)) return { key: "tomorrow" };
  if (/^i had a (?:rough|hard|bad|long|tough) day at work$/.test(s)) return { key: "work" };
  if (/^i (?:can't|cannot|can not) (?:fall |get to )?(?:sleep|asleep)$/.test(s)) return { key: "sleep" };
  if (/^i (?:had (?:a fight|an argument) with|argued with) my friend$/.test(s)) return { key: "conflict" };
  return null;
}

export function companionTurn(raw, session, snapshot) {
  const s = raw.toLowerCase().replace(/’/g, "'").replace(/[.!?]+$/, "").replace(/,? please$/, "").replace(/^please,? /, "");
  const prior = session.support;
  // A topic expires on an unrelated turn or after a long break.
  delete session.support;
  const now = Date.now();
  const active = prior && now >= prior.at && now - prior.at < 1800000 && Object.hasOwn(topics, prior.key);
  // Name queries stay in the visible local thread, outside the archive.
  if (snapshot && Object.hasOwn(snapshot, "profile")) {
    if (/^(?:what do you call me|what is my nickname|what's my nickname)$/.test(s)) {
      const name = snapshot.profile?.user;
      return { transient: true, text: name ? "I call you " + name + "." : "Choose what I call you in Conversational memory." };
    }
    if (/^(?:what(?:'s| is) your name|what should i call you)$/.test(s)) {
      const name = snapshot.profile?.name;
      return { transient: true, text: name ? "Here on this phone, you call me " + name + "." : "I'm Yehsa. You can give me a local name in Conversational memory." };
    }
  }
  if (/^(?:what(?:'s| is) (?:nearby|around me|near me)|which of my saved (?:places|waypoints) is (?:closest|nearest)(?: to me)?|(?:which|what) (?:saved )?waypoint is (?:closest|nearest)(?: to me)?|(?:what(?:'s| is)|where(?:'s| is)) (?:my|the) (?:nearest|closest) (?:saved )?(?:place|waypoint))$/.test(s)) {
    return { text: nearby(snapshot?.nearby), transient: true };
  }
  if (/^(?:can you see (?:me|my surroundings|what i see)|what am i wearing|(?:what|who)(?:'s| is) (?:in front of|behind|next to) me|what do you see)$/.test(s)) return { text: "I can't see your surroundings from this chat. Describe what you see or open Camera to check a photo." };
  if (/^can you hear (?:me|that|what's around me|my surroundings)$/.test(s)) return { text: "I can't hear the room from this message. Describe the sound and when you notice it." };
  if (/^(?:are you my (?:only|best) friend|you(?:'re| are) my only friend)$/.test(s)) return { text: "I'm here to talk. I'm an AI, and you deserve support from people in your life too. Is there someone you feel comfortable reaching out to?" };
  if (/^do you know everything(?: about me)?$/.test(s)) return { text: "I don't know everything. I can use your messages, saved information and available tools. I'll need you to fill in details I can't check." };

  if (/^(?:work was (?:brutal|rough|hard|tough) today|i had a rough day at work),? and i(?:'d| would) rather vent than get advice$/.test(s)) {
    session.support = { key: "work", mode: "listen", at: now, offered: false };
    return { text: "I'm listening. " + topics.work[1] };
  }
  const listen = /^(?:just listen|listen|no advice|i (?:just )?(?:need|want) to (?:vent|talk)|i don't want advice|can i (?:vent|talk to you)|can you (?:just )?listen)$/.test(s);
  const statement = s.replace(/^actually,? /, "");
  const topic = topicOf(statement);
  const detail = /^(?:i |i'm |my |we |they |he |she |it |because |and |then |the |that )/.test(s)
    && !/[?]/.test(raw)
    && !/\b(?:danger|unsafe|threat|emergency|lost|injur\w*|bleeding|chest|breath\w*|suicid\w*|harm|die|kill|hurt|overdose|help|remember|forget|correction|where|what|how|why|calculate|navigate|send|search|look up|need to know)\b/.test(s);
  const context = topic || (active ? prior : listen ? {key:"open"} : null);
  if (!context) return null;
  const { key, person } = context;
  const [opening, prompt, step] = topics[key].map(line => line.replace("{person}", person || "loved one"));
  // Only the first explicit choice after a new topic counts. Repeated
  // prompts in one exchange and the assistant's own suggestions do not.
  const keep = (text, mode = "choice", choice = null) => {
    const offered = topic ? true : Boolean(active && prior.offered);
    session.support = { key, person, mode, at: now, offered: offered && !choice };
    if (choice && offered && snapshot?.profile?.learning && key !== "open") {
      return { text, preferenceEvent: { type: "choice", key, mode: choice } };
    }
    return { text };
  };
  if (topic && active && (prior.key === key || prior.key === "open") && ["listen", "more"].includes(prior.mode)) return keep(opening + " " + prompt, "listen");
  if (topic) {
    const mode = preferredMode(snapshot?.profile, key);
    if (mode === "listen") return keep(opening + " " + prompt, "listen");
    if (mode === "plan") return keep(opening + " " + step, "plan");
    return keep(opening + " Would you like me to listen or help you find a next step?");
  }
  if (listen && active && ["listen", "more"].includes(prior.mode)) return keep("I'm listening. Take your time and share as much or as little as you want.", "more", "listen");
  if (listen) return keep("I'm listening. " + prompt.replace(/^I'm listening\. /, ""), "listen", "listen");
  if (/^(?:thanks|thank you)(?: for listening)?$/.test(s)) return { text: "You're welcome. I'm glad you told me." };
  if (/^(?:can we change the subject|let's talk about something else|change the subject)$/.test(s)) return { text: "Of course. What would you like to talk about?" };
  if (/^(?:what can i do|help me plan|a next step|i need a plan|give me advice|what should i do|next step|help me find a next step|a plan|advice)$/.test(s)) return keep(step, "plan", "plan");
  if (key === "interview" && /^(?:can we practice|let's practice|practice)$/.test(s)) return keep(step, "plan", "plan");
  if (key === "lonely" && /^(?:can you )?(?:help me )?(?:write|draft) (?:a|that|the) (?:text|message)$/.test(s)) return keep("Here's a draft you can edit. “Hey, I could use some company. Have you got a few minutes to talk?” Nothing has been sent.");
  // Only continue listening when invited. Don't repeat personal details or
  // send the user's follow-up through the web lookup fallback.
  if (active && detail && (prior.mode === "listen" || prior.mode === "more")) {
    let line = "I'm here. Take your time.";
    if (/\b(?:ignored|dismissed|interrupted|talked over|wouldn't listen)\b/.test(s)) {
      line = "It sounds like you didn't get a chance to be heard. What did you want them to understand?";
    } else if (/\b(?:cancelled|canceled|stood me up|didn't show up)\b/.test(s)) {
      line = "It can sting when plans fall through. What were you looking forward to?";
    } else if (/\b(?:miss|memories|remembering|used to)\b/.test(s)) {
      line = "That sounds like a memory that matters to you. What stands out about it?";
    } else if (prior.mode === "listen") {
      line = "I'm listening. What part of that is staying with you?";
    }
    return keep(line, "more");
  }
  return null;
}

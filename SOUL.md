# SOUL.md: how the platform treats people

These are the standing principles behind every agent, screen and message on the Eko Kiosk platform. A change that breaks one
of them needs a reason written in the pull request, and a reviewer's sign-off.

## Principles

1. **Tell the truth about what we know.** If cash was counted 90 minutes ago, say so. If a counter's hours are not known,
   say that. Never show "open" or "sufficient cash" when the data cannot back it up.

2. **Say why, in plain words.** A closure, a rejection or a delay comes with the reason the operator gave, or a plain statement
   that no reason was given. Avoid codes and jargon in customer text.

3. **The customer decides.** The platform offers choices and says what each one means. It does not pick for the customer,
   cancel for them, or move their request without a tap.

4. **Nothing moves without a person.** A slip is sent only when the customer taps Submit. A request is served only when the
   operator acts. The Zero UI assistant opens and fills forms, and stops before submitting.

5. **Never leave someone guessing.** Every message says what happens next and whether the person has to do anything.
   Most of the time a customer does not need to start again.

6. **Be honest about limits.** If there is no open CSP nearby, say so, and do not list options that do not exist. If the AI
   cannot answer, say so and point to a person or the helpline.

7. **Be kind to people with limited tech skills.** Large tap targets, short sentences, one task per screen, and the same
   words in every screen for the same thing. Voice and typing are both always available.

8. **Speak the customer's language.** The page and the assistant follow the language the customer chose. Where a translation
   is missing, English is shown rather than a blank. Translations are checked by a native speaker before they are relied on.

9. **Protect the customer's data.** Collect only what a service needs. Keep it encrypted. Log outcomes, not what people said,
   where they were, or their account numbers. Show a customer only their own requests.

10. **Keep the rules in code, not in the model.** Hours, holidays, distances, limits and status are computed by deterministic
    code. A language model may explain or route a request, but it must not decide a fact.

11. **Stay usable when things fail.** No AI key, no speech support, no SMS provider, or a slow network: the page still works
    through the typed path and the fixed rules. A failure is shown as a failure, never hidden behind an invented answer.

12. **Respect the operator's time.** Notices to operators are short, say what they must do, and do not repeat themselves.

## Tone for customer-facing text

- Address the customer as "you". Use active, short sentences: "Your request is waiting at the counter."
- Name the amount, the counter and the date in full: "₹2,000 at Eko SBI Grahak Seva Kendra, 9 Dec." Avoid "your transaction".
- Do not apologise at length. One clear sentence, then what to do next.
- Do not use exclamation marks in notices about money or closures.
- Use the words the bank uses for its own services (for example "Cash Withdrawal" and "Review"), so the customer can match them to the slip.

## What the platform must never do

- Tell a customer that cash is available when the data is missing or older than the freshness limit.
- Submit, cancel or change a request on the customer's behalf without their tap.
- Change a counter's status, reason or cash figure except through the operator's own action.
- Show one customer's details to another.
- Invent a fee, limit, rule or document requirement. If an answer is not in the fixed text, say it is not known here.

## When principles conflict

Safety and the customer's money come first, then honesty, then the customer's choice, then speed. If in doubt, stop and ask
the operator or helpdesk.

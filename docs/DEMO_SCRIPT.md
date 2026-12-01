# MessMate: 3.5-minute demo script

**Setup (before recording)**
- `npm run dev`, browser window 1440×900, zoom 100%. Close devtools.
- Open `http://localhost:3000/demo` → wait for "Demo data ready". This seeds Arjun and 7 days of history.
- Check the top-right badge: **MOCK (recorded)** (or **LIVE Swiggy MCP** if connected). For a flawless take, use mock.
- Optional: with `ANTHROPIC_API_KEY` set, the chat header says "Claude · claude-opus-5-5" and the menu parse is real vision.

Timings are cumulative. Read the **Say** lines at a calm pace.

---

### Scene 1: Problem hook (0:00–0:25)
**Show:** `/demo` persona card.
**Say:** "In our survey of **[XX]% of hostel students** *(placeholder: insert survey stat)*, most said they skip at least one mess meal a week, then order whatever's fastest at 10 pm. That means low protein and blown budgets. Swiggy knows what's on the menu nearby. It doesn't know what the mess served tonight. MessMate does."

### Scene 2: Onboarding (0:25–0:45)
**Click:** "Start from onboarding". The form is pre-filled for Arjun.
**Say:** "Arjun sets his hostel gate as the delivery point, says he's non-veg, sets a 90 g protein goal and ₹200 a day for delivery. He can connect his Swiggy account with OAuth, or use demo data."
**Click:** **Use demo data**.

### Scene 3: Mess menu upload (0:45–1:10)
**Show:** `/menu`. **Click:** **Use sample** (the notice-board photo).
**Say:** "He uploads a photo of the mess notice board once. Claude vision turns it into a day-by-meal grid, and every dish maps to estimated macros from IFCT/INDB-based values. If the OCR gets something wrong, he fixes it here." *(Remove a dish chip, type one back in.)*
**Click:** **Save menu & go to Today**.

### Scene 4: Dashboard gap (1:10–1:35)
**Show:** `/today` rings and nudge.
**Say:** "Breakfast and lunch are logged, snacks half. Tonight's dinner was chapati and dal, and he skipped it." *(Tap "Skipped" on dinner if needed.)* "The rings update straight away. He's **4x g short on protein with ₹200 left**, and MessMate tells him."
**Click:** the orange **I'm hungry** button.

### Scene 5: Agent + live MCP trace (1:35–2:15)
**Show:** chat on the left, **MCP Trace panel** on the right. Point at the trace.
**Say:** "Now the agent works. Every row on the right is a real MCP tool call to Swiggy Food: resolve the address, then `search_menu` for grilled chicken, eggs, paneer. Each call shows its arguments, latency and a guardrail verdict *before* it runs."
**Show:** three ranked option cards.
**Say:** "Three options, ranked by protein per rupee, how much of the gap they close, ETA and rating. Macros are labelled as estimates."

### Scene 6: Guardrails (2:15–2:40)
**Click:** **Pick this** on the egg option. The trace streams `get_food_cart → update_food_cart → fetch_food_coupons → apply_food_coupon`.
**Click:** the `update_food_cart` row in the trace to expand its checks.
**Say:** "This is the part we care most about. The model never gets `place_food_order`. A plain-TypeScript policy layer checks every call: allowlist, at most 12 calls, no duplicates, one restaurant, only the item Arjun picked, his diet and allergies, and his budget, capped at Swiggy's ₹1000 limit. If the model tries anything else, the call is blocked and shows up red here."

### Scene 7: Confirm (2:40–2:55)
**Show:** `/confirm`. Scroll slowly.
**Say:** "Items, estimated macros, the price breakdown, the best COD coupon applied (saving ₹25), ETA, the full hostel address, and a green guardrail checklist. Nothing is ordered until he taps."

### Scene 8: Simulated order (2:55–3:05)
**Click:** **Place order**.
**Say:** "In the demo, orders are simulated, and real orders also need him to type CONFIRM. An idempotency lock means a double tap can never order twice." *(The trace shows the order gate's final re-check and `place_food_order: SIMULATED`.)*

### Scene 9: Weekly summary (3:05–3:20)
**Click:** **This week**.
**Say:** "Over the week: protein goal hit on more days, less spent than impulsive late-night orders, coupon savings, and most orders were high-protein picks."

### Scene 10: Impact + architecture (3:20–3:30)
**Click:** **For Swiggy** (top bar), then **Architecture**.
**Say:** "For Swiggy, this is a campus pilot: two campuses, four weeks, aiming at more orders per student and a bigger healthy-category share. These numbers are simulated. Under the hood: the LLM suggests, policy code decides, and the student confirms. Built on the Swiggy Food MCP."

---

**If something breaks live:** in the chat, click **Switch to recorded data** in the error card and re-ask. To restart a take, open `/demo`.

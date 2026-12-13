# Demo video: 3 minutes

Record on the laptop, where Pod signs in with a real Bilt account and shows the building from the real lease. Bilt only lets the hackathon sign-in return to `localhost:45454`, so the public site shows a sample resident instead.

**Real in this recording:** Bilt sign-in, building and unit, Claude's agents, the brand pages (String), AWS closing the cart, and the payment flow (Whop's sandbox, so no money moves).
**Not real:** the neighbors' carts, the order to the grocery store, and the deals on the Brands tab.

## Before you record

1. In one terminal: `DATA_MODE=live npm run seed`. It resets the carts and sets the demo clock to 5 PM.
2. In a second terminal: `npm run dev:demo`. Leave it running.
3. Open http://localhost:45454 in a phone-sized window and sign in with Bilt. **Do this off camera**, because it shows your phone number and code. Stop at **Welcome home** and check the building and unit are right.
4. Type this in the first terminal, but don't press Enter yet: `npm run close -- ` (with the space at the end).

To start over, run step 1 again, then sign out and sign in. Step 1 also clears your own cart and savings if you had joined a cart.

## The script

| Time | Do | Say |
| --- | --- | --- |
| **0:00** | Show **Welcome home**. | "If you order groceries for one, the fees hurt. Twenty-two dollars of food becomes thirty. Meanwhile your neighbor is paying the same fees for the same store. Pod is for buildings that use Bilt. I signed in with Bilt, and it already knows my building and unit from my lease." |
| **0:20** | **Continue**, enter a 6-digit passcode. On Home, under **Buy it again**, tap **+** on Oat Milk, Bananas, Large Eggs and Coffee Beans. | "I shop on my own, like any grocery app. Oat milk, bananas, eggs, coffee." |
| **0:35** | Open the cart. Point at the two fees. | "Twenty-two forty-six of groceries, and eight dollars of fees. Thirty forty-five alone." |
| **0:45** | Tap **Make a whole**. | "So I tap Make a whole. Pod finds the best open cart in my building. My neighbors are at eighteen dollars, and my order takes it past the thirty-five dollar minimum. I see their total, never their names or what they bought." |
| **1:00** | Tap **Add my order**. Enter the test card. Tap **Hold $24.46**. *Cut the typing.* | "I pay only my own share, twenty-four forty-six. Whop holds my card. It isn't charged unless the cart goes ahead, and if it doesn't fill, the hold is released." |
| **1:20** | Show **Your order is in**. Copy the page address, paste it after the command, press Enter. Come back to the page. | "Normally this waits for the deadline. I'll close it now. A workflow on AWS locks the cart, charges each person their share, and places one order for the building. The order to the store is simulated in this demo." |
| **1:40** | The page changes to **Your groceries are ordered**. Open **Savings**. | "One delivery, my own bag, and five ninety-nine saved on one order." |
| **1:50** | Back to Home. In the prompt bar: `Taco night for 4 and a slim wallet`. *Cut the wait, about 10 seconds, but keep the four agents on screen.* | "I can also just say what I need. Four Claude agents split the work. One plans, one matches groceries, one goes to a real brand's site, and one checks everything." |
| **2:15** | Tap **Review in cart**. Show the **Tap to keep** marks. | "Nothing gets bought for me. It all waits here until I say yes." |
| **2:25** | **Brands** tab. Scroll to **Shop now**, open **Buck Mason**. Items appear one by one. Tap one, pick a size, tap **Add to cart**. *Cut the wait, about 5 seconds to the first item.* | "I can shop brands too. Behind this page, a String browser is reading Buck Mason's own site, so these are today's prices and sizes, and they go in the same cart. The deals above are samples of where this goes next: a building reaching a brand's free shipping together." |
| **2:45** | Back to Home. | "Pod runs on Netlify Server, with AWS closing every cart, Claude doing the planning, String reading the brands, and Whop holding the money. Your neighbors already live here. Now their groceries can come together. That's Pod." |

**Test card:** `4242 4242 4242 4242`, any future date, any 3-digit code, any email.

## If something goes wrong

- **No carts in your building:** check you started with `npm run dev:demo`, run the seed again, then sign out and back in.
- **The wallet isn't found:** delete what was added and ask again, or cut to the Brands tab.
- **Bilt sign-in fails:** use https://pod-building-carts.netlify.app. The flow is the same with a sample resident in a sample building, and every sign-in there starts as a new person with an empty cart. Don't say the building comes from a lease.

## Don't say

- That Pod places a real order with a store.
- That the brand deals are real, or that those brands are partners.
- That payments are live. They're in Whop's sandbox.

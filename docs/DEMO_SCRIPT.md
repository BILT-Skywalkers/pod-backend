# Demo video: 3 minutes

Record on the laptop, where Pod signs in with a real Bilt account and shows the building from the real lease. Bilt only lets the hackathon sign-in return to `localhost:45454`, so the public site shows a sample resident instead.

**Two people:** you and Rhea, each signed in with your own Bilt account, in two windows on one laptop. You both need to be in the same Bilt building.

**Real in this recording:** both Bilt sign-ins, the building and units, the cart you fill together, Claude's agents, the brand pages (String), AWS closing the cart, and the payment flow (Whop's sandbox, so no money moves).
**Not real:** the order to the grocery store, grocery prices, and the deals on the Brands tab.

## Before you record

1. In one terminal: `DATA_MODE=live npm run seed`. It switches Pod to real time and clears your building's carts, orders and savings. It should say `Pod runs on real time`.
2. In a second terminal: `npm run dev:demo`. Leave it running. A new cart closes **one minute after it reaches $35**, and never stays open longer than **5 minutes**.
3. Open http://localhost:45454 in two windows, side by side: yours in normal Chrome, Rhea's in **Incognito**. Two normal windows would share one sign-in.
4. Sign in with Bilt in each. The receipt email on **Welcome home** is optional. **Do this off camera**, because it shows phone numbers and codes. Both **Welcome home** screens must show the **same building name**.
5. Set a Pod passcode in Rhea's window and stop at Home. Leave yours on **Welcome home**.
6. Copy the test card number so you can paste it. Follow the table in order: your four items go in the cart **before** Rhea pays. Once Rhea taps **Pay**, you have about **1 minute 45 seconds** to tap yours.

7. For **Add to Bilt balance** at 2:37: in your window, open https://staging.biltrewards.com/checkout/ and enter the staging password, off camera. Do it before you start a payment. On Bilt's page: **Continue as guest**, **Debit or credit card**, `4111 1111 1111 1111`, 03/30, 737, **Add card**, **Pay now**.

**Another take:** run step 1 again, reload both windows, and empty any items left in either cart. You stay signed in. To start from sign-in again, tap your address at the top of Home, then **Sign out**, in both windows.

## The script

| Time | Do | Say |
| --- | --- | --- |
| **0:00** | Your window: **Welcome home**. | "If you order groceries for one, the fees hurt. Twenty-two dollars of food becomes thirty. Meanwhile your neighbor is paying the same fees for the same store. Pod is for buildings that use Bilt. I signed in with Bilt, and it already knows my building and unit from my lease." |
| **0:15** | **Your window:** **Continue**, enter a 6-digit passcode. On Home, tap **+** on Oat Milk, Bananas, Large Eggs and Coffee Beans. Open the cart and point at the two fees. | "I shop on my own, like any grocery app. Twenty-two forty-six of groceries, and eight dollars of fees. Thirty forty-five alone." |
| **0:30** | **Rhea's window:** tap **+** on Coffee Beans, Greek Yogurt and Bananas ($17.97). Cart, **Make a whole**, **Start a new cart**, tap the delivery time, test card, **Pay $19.97**. *Speed this up. The cart stays open 5 minutes from here.* | Rhea: "I live in the same building. I need a few things, so I start a cart. It stays open for my neighbors, and the clock starts now." |
| **0:45** | **Your window:** tap **Make a whole**. The best match shows **$17.97 from neighbors**. | "So I tap Make a whole, and Pod finds the cart a neighbor just started. My order takes it past the thirty-five dollar minimum. I see the total. I never see who they are or what they bought, and they can't see mine." |
| **1:00** | Tap **Add my order**. Enter the test card. Tap **Pay $24.46**. *Cut the typing.* Show Rhea's order page: its total goes to **$40.43** by itself. | "I pay only my own share, twenty-four forty-six. Whop holds my card. It isn't charged unless the cart goes ahead, and if it doesn't fill, the hold is released." |
| **1:20** | Let the Pod logo draw itself and tap **Done**. Show **Your order is in** and tap **Done** again, which goes Home. In your window, open **Orders**, tap the order to show the countdown at **Cart locks**, then go back to **Home** in both windows. *Cut the wait: the order goes through within about a minute and a half of you joining.* | "We're past thirty-five dollars, so this cart is going ahead. Normally it stays open for up to two hours so more neighbors can join. For this demo it closes within a minute. Then a workflow on AWS locks the cart, charges each person their share, and places one order for the building. The order to the store is simulated in this demo." |
| **1:40** | The **Your groceries are ordered** notification appears in **both** windows. Tap it to show the finished tracker and bag number, and hold for two seconds while the **Bilt points** count up. Open **Savings** in yours. | "One delivery, two bags, and five ninety-nine saved. I'd earn Bilt points on it too. Pod is free for neighbors. Our plan is for Bilt to pay for each building, through Whop." |
| **1:50** | Back to Home. Tap the round Pod logo at the bottom right (**AI shopper** shows when you point at it) and type `Taco night for 4 and a slim wallet`. *Cut the wait, about 10 seconds, but keep the four agents on screen.* | "I can also just say what I need. Four Claude agents split the work. One plans, one matches groceries, one goes to a real brand's site, and one checks everything." |
| **2:15** | Hold on the **Buyer** line, then the **orders are placed** notification. *Needs a saved card: leave "Save card" ticked when you pay at 1:00.* | "And I didn't tap anything else. It joined a neighbor's cart if there was one, paid with my saved card, and told me when it was done." |
| **2:25** | **Brands** tab. Scroll past the sample deals to **Shop now**, open **Buck Mason**. Items appear one by one. Tap one, pick a size, tap **Add to bag**, then **Review my bag**. *Cut the wait, about 5 seconds to the first item.* | "I can shop brands too. Behind this page, a String browser is reading Buck Mason's own site, so these are today's prices and sizes. They go in their own bag, apart from the groceries." |
| **2:37** | Tap **Buy with Pod**, pick **Add to Bilt balance**, tap **Continue to Bilt**. Show Bilt's page with the test card added, tap **Pay now**, and hold on **Added to your Bilt balance**. *Cut the loading and the typing.* | "And this is where Pod goes next: paying with my rent. That's Bilt's own checkout, in test mode. It's a preview. Bilt can't add charges to rent yet, so no order is placed." |
| **2:48** | Tap **Done**, which goes Home. | "Pod runs on Netlify Server. AWS closes the carts, Claude plans, String reads the brands, and Whop holds the money. Your neighbors already live here. Now their groceries can come together. That's Pod." |

**Test card for Whop:** `4242 4242 4242 4242`, any future date, any 3-digit code, any email.
**Test card for Bilt's page:** `4111 1111 1111 1111`, 03/30, 737.

## If something goes wrong

- **The cart takes too long to close:** open the order, tap **Help**, and copy the order number. Run `npm run close -- ` followed by that number. It closes right away.
- **The time ran out before you joined:** Rhea's hold is released. Start a new cart.
- **You can't see Rhea's cart:** check that both windows show the same building name, and that Rhea reached **You're in the cart**.
- **Your buildings differ, or only one of you can sign in:** start the app with `SAMPLE_NEIGHBORS=on npm run dev:demo`, run the seed, then sign out and back in. Your building gets sample neighbors' carts. Say on camera that they're sample data.
- **The wallet isn't found:** delete what was added and ask again, or cut to the Brands tab.
- **Bilt's checkout won't open or asks for a password:** go back, unlock the staging page (step 7 above), then start the payment again. If it still fails, skip to the last row.
- **Bilt sign-in fails:** use https://pod-building-carts.netlify.app. The flow is the same with a sample resident in a sample building, and every sign-in there starts as a new person with an empty cart. Don't say the building comes from a lease.

## Don't say

- That Pod places a real order with a store.
- That the brand deals are real, or that those brands are partners.
- That Bilt has agreed to pay for Pod. It's our plan for how Pod makes money.
- That Pod gives out Bilt points. The number is an estimate, at 1 point per dollar, and the card says so.
- That the $2 is Pod's fee. It's each neighbor's part of the delivery fees.
- That payments are live. They're in Whop's sandbox.
- That you can pay with rent today. **Add to Bilt balance** on the payment page is a preview: it places no order.
- That Apple Pay or Google Pay work. Whop supports both, but not in its sandbox, so Pod shows them as unavailable.

# Signature embeds: plan

Paste a Qortal transaction signature (or a trade's AT address) into a post,
and Torq shows a live card built from the chain: a trade, a name bought, a
payment, and so on.

Every reader's own node builds the card from the chain, so the card is
proof. A screenshot can be faked. A signature can't.

## What was checked (2026-12-08, local node 6.1.9)

- `/transactions/signature/{sig}` returns any transaction. A trade offer's
  `DEPLOY_AT` carries `aTAddress`.
- `/crosschain/trade/{atAddress}` answers fast for open, cancelled and
  completed trades.
  - Seller: `qortalCreator`.
  - Buyer: `qortalPartnerReceivingAddress`. (`qortalPartnerAddress` is the
    buyer's trade-bot key, not their account.)
  - No buyer yet: the partner comes back as `1111111111111111111111111`.
  - Example of a completed trade: 10 QORT for 0.03485 LTC, mode `REDEEMED`.
- `/crosschain/trades` (the completed-trades list) timed out after 25 s, even
  for a 3-day window. Never build cards or pickers on it.
- Hub lets Q-Apps call `BUY_NAME`, `CREATE_TRADE_BUY_ORDER`, `VOTE_ON_POLL`
  and `JOIN_GROUP`, so cards can have buttons.
- Hub has no link for a transaction. Its `qortal://use-embed/` types are
  POLL, IMAGE, VIDEO and ATTACHMENT. In Q-Chat, an unknown type shows an
  empty embed.

## Which signatures get which card

### Rich cards (phase 1)

| What | Transactions | Card | Button (phase 2) |
|---|---|---|---|
| Trade | the offer (`DEPLOY_AT`), the buyer's `MESSAGE` to the AT, the AT's payout, or the AT address itself | "@seller sold 10 QORT to @buyer for 0.03485 LTC", price per QORT, coin badge, and the state: Open offer / In progress / Completed / Refunded / Cancelled | Buy (open offers only) |
| Name registered | `REGISTER_NAME` | avatar, "@name registered", View profile | |
| Name bought | `BUY_NAME` | "@buyer bought @name from @seller for 50 QORT" | |
| Name for sale | `SELL_NAME` | the listing, with its live state: For sale / Sold / Taken off sale | Buy for 50 QORT |
| Name changed | `UPDATE_NAME` | "@old is now @new" | |
| Payment | `PAYMENT`, `MULTI_PAYMENT`, `TRANSFER_ASSET` | "@a sent 25 QORT to @b" | |

### Cards Torq already has (phase 3)

- `CREATE_GROUP`, `JOIN_GROUP`: the group invitation card (`GroupInviteEmbed`).
- `ISSUE_ASSET`, `CREATE_ASSET_ORDER`: the asset card (`loadQAsset`), plus
  the order.
- A Q-Fund `DEPLOY_AT`, or a payment to a Q-Fund AT: the Q-Fund card, plus
  "@x gave 50 QORT".
- `ARBITRARY` (any QDN publish): build its `qortal://` link and show the card
  Torq already shows for it (Q-Tube video, Q-Share, Q-Blog and so on).
- `CREATE_POLL`, `VOTE_ON_POLL`: the on-chain poll with its results, and a
  Vote button.
- `REWARD_SHARE` to someone else: "@sponsor is sponsoring @minter".
- A block (block signature, or "block 2824826"): "Block 2,824,826 minted by
  @x, 12 transactions".

Built 2026-12-08, with these choices:

- Group cards (create, update, join, leave, invite, admin added or removed)
  show who and the group's own card inside. Bans and kicks stay plain.
- Polls show live results. On a post or page, tapping an option votes
  (`VOTE_ON_POLL`; Hub confirms), never in the composer. Hub's app ratings
  (`app-library-APP-rating-…`) show as stars with the app's card.
- An asset order shows Open, Part filled, Filled or Cancelled from
  `/assets/order/{signature}`.
- A QDN publish shows the app's card, a Torq post as a quoted post, Q-Fund,
  Q-Blog and Q-Music as their cards, and anything else by its title and
  description. Private services get no card.
- A reward share to oneself is a "Minting key"; a negative share is
  "Reward share removed".
- Blocks: `qortal://APP/Torq/block/<height or signature>` and the
  `/block/…` page, which lists the block's transactions (private ones
  without their sender). A bare block signature pasted in the composer
  becomes the link; a bare number stays text.

### Everything else

A plain card: what kind of transaction it is, who made it, when, the fee,
its block and confirmations.

### Never a card

- `CHAT`, and `MESSAGE` that isn't part of a trade. These are private
  conversations. The text stays as text.
- Group bans and kicks get only the plain card, with no name of the person
  banned.

## How the cards look

- One frame for all of them: icon and title, the body, then a footer
  reading "On chain, 1,203 confirmations, 2 Dec 2026", with Copy signature.
- No block yet: "Pending". Not found: "Not found yet", asked again later
  (as SuperLikes already do). Not a Qortal transaction: no card, the text
  stays.
- Names, not addresses: primary name, or a short address when there is none.
- Told from the reader's side: "You bought @name" when the reader is the
  buyer.
- Tapping the card opens the transaction's page.

## Links

Recommended:

- `qortal://APP/Torq/tx/<signature>`
- `qortal://APP/Torq/trade/<AT address>`

In Torq these show the card. Anywhere else in Hub (Q-Chat, Quitter, other
apps) they open Torq on that page. This works today, with no change to Hub.

A bare signature or AT address on its own in a post also shows the card,
but only if the node finds it. Otherwise it stays text. This means people
can paste straight from a wallet. Pasted into Torq's composer, it becomes
the link, so Quitter readers get something they can open. The author can
still turn the card off (`plainLinks`).

Not recommended for now: a neutral `qortal://use-transaction/…` link.
Outside Torq it does nothing until Hub supports it. That could come later
as a Hub PR, and Torq would read both.

## Where in the code

- `src/utils/chainLinks.ts`: finds and parses the links, bare signatures
  (base58, 64 bytes, so 86–88 characters) and AT addresses (`A` plus 33
  characters). These join `cardEmbedUrls` in `src/components/CardEmbeds.tsx`.
- `src/utils/chainTx.ts`:
  - `loadTransaction`: once a transaction is in a block it is final, so it
    is cached for good. The copies in `superLikes.ts` and `qtubeStats.ts`
    move onto it.
  - `loadTrade`: Completed, Refunded and Cancelled are cached for good.
    Open and In progress are asked again every 30–60 s while on screen.
  - `loadNameSale`.
  - `describeTransaction(tx) -> ChainEmbed`: pure, with unit tests.
- `src/components/chain/`: `ChainEmbed.tsx` (the frame, and which body to
  show), `TradeCard`, `NameCard`, `PaymentCard`, `GenericTxCard`.
- Routes `tx/:signature` and `trade/:atAddress` in `src/routes/Routes.tsx`:
  the card shown large, plus Details (every field).
- Composer: a pasted signature becomes the link, with the card preview
  where pasted links already get one.
- A changelog entry.

## Phases

1. **Read-only cards.** Links and bare signatures, the plain card, trades,
   names, payments, the transaction and trade pages, pasting in the
   composer.
2. **Buttons.** Buy a name, buy a trade offer, live state while the card is
   on screen.
3. **More cards from ones Torq has.** Groups, assets, Q-Fund, QDN
   publishes, polls, sponsorship, blocks. Built 2026-12-08.
4. **Share from my wallet.** A composer button that lists my recent
   trades, name buys, sales and registrations, and payments. I pick one and
   it goes in the post.
   - As seller, my trades are my `DEPLOY_AT`s (the creator is my own
     address).
   - As buyer, my trades are the AT payouts to my address.
   - Built on `/transactions/search?address=…&txType=…`, or Hub's
     `GET_USER_WALLET_TRANSACTIONS`. Never on `/crosschain/trades`.
   - Optional: offer Share after Torq's own transactions (a SuperLike's
     payment).

## Risks

- **A Buy button in a feed invites scams.** For example, a name listed at
  10 times its worth, or a trade offer far above the market.
  - The card always shows the live price from the chain, never a price from
    the post.
  - Trades are compared with `/crosschain/price/{chain}`, with a warning
    when the price is well above recent trades.
  - Hub's own confirm still shows the amounts.
- **Trade offers change fast.** Buy shows only while the offer is open, and
  the state is checked again right before buying.
- **Offline sellers.** Buying an offer spends the buyer's coins into the
  trade's lock at once (Core's `respondmultiple`), and only the seller's
  online trade bot can finish it. With the seller offline the coins sit
  locked until the trade times out. `/crosschain/trade/{AT}` gives
  `creatorPresenceExpiry` while the seller's bot is online; Buy shows only
  then, and it is checked again right before buying. `/crosschain/tradeoffers`
  still lists offers from 2023 whose sellers are long gone.
- **Many cards on a public node.** Cards load only when on screen, and
  anything final is never fetched again.
- **No buyer yet** comes back as `1111111111111111111111111`.
- **Amounts come as strings.** Format them as they are, so no foreign-coin
  decimals are lost.

## Decisions

1. Link format: `qortal://APP/Torq/tx/…` (recommended), or a neutral link
   that needs Hub.
2. Buy buttons in phase 2: yes (built 2026-12-08).
3. Start with trades, names and payments?

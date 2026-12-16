# Changelog

## 1.10.1 — 2026-12-15

### Changed

- An invalid address is now reported under its field instead of above the button.
- Coins now names each coin's controls and shows why a coin cannot be selected.
- Buttons, fields and switches now have clearer outlines in both themes.
- Copyable addresses and IDs are now real buttons that say what they copy and report a failed copy.
- Icon buttons now show their hint on keyboard focus as well as on hover.
- A recovery phrase, watch source, node URL or amount the wallet refuses is now reported under its field.
- Blocks on Wallet, Receive and Coins now have headings or names for screen readers.
- A staking amount the wallet refuses is now reported under its field.

### Fixed

- Review send no longer slows down in wallets with a long history.
- Editing a contact with an invalid address no longer removes the contact.

## 1.10.0 — 2026-12-13

### Added

- Add wallet can create a new wallet with its own recovery phrase.

### Changed

- Add wallet and Send from a key keep their main button active and show an error under each field that needs fixing.
- Convert keeps its Review and Return buttons active, shows an error under each field that needs fixing and submits with Enter.
- Dialogs in Settings and Staking keep their main button active and show an error under each field that needs fixing.
- Wallet setup, unlock and restore keep their main button active, show an error under each field that needs fixing and submit with Enter.
- Send keeps Review send active, shows an error under each field that needs fixing and submits with Enter.

### Fixed

- Private keys exported in Bitcoin's compressed format can now be imported and used in Send from a key.
- A double-click on Review no longer confirms a send or a stake; Send from a key and Add wallet got small keyboard and screen reader fixes.
- The Paste button on the wallet restore screen no longer overlaps the recovery phrase field.
- Send from a key submits on Enter and says what went wrong after a failed attempt; Staking dialogs no longer lose keyboard focus.

## 1.9.0 — 2026-12-08

### Fixed

- Convert shows your deposit address and QR code right away, even offline, and reports a failed balance check instead of showing zero.
- Dialogs keep keyboard focus inside, close on Escape and no longer close on an outside click while you fill in a form.
- Dialogs in Settings submit on Enter and say what went wrong after a failed attempt.
- Each node in Settings has its own Use button; editing or removing a node no longer switches the wallet to it.
- Segmented switches are announced to screen readers as radio buttons, tabs or button groups and follow the matching keyboard rules.
- Screen readers can move through Settings by headings and lists, and the keyboard focus ring is easier to see.
- Long node descriptions in Settings wrap instead of being cut off, the Convert form no longer shifts when a deposit arrives, and more controls have names for screen readers.

## 1.8.0 — 2026-11-23

### Added

- Unlock your wallet with Touch ID on a compatible Mac. Enable it after entering your wallet password or later in Settings. You can use your password at any time and set up Touch ID again if your fingerprints change.

## 1.7.0 — 2026-11-08

### Changed

- The desktop app now requires macOS 13 Ventura or later. Automatic updates respect this minimum system requirement.

## 1.6.0 — 2026-10-20

### Added

- Manage delegated coins in the new Staking page, including coins controlled by imported delegated keys. See available, locked and pending balances, unlocking times and the latest reward. Unstake a chosen amount or the available maximum while keeping the remainder delegated, and return tokens to an ordinary wallet address. Activity combines local operations with confirmed transactions found in the blockchain, distinguishes rewards from restaked coins, and shows five entries at a time with Show more. Send uses only ordinary coins and directs you to unstake first when those funds are insufficient. Review and confirm staking transfers in separate dialogs that retain entered amounts when closed. Pending operations reserve their coins, support pausing retries and offer a separately reviewed recovery transfer; conflicts are checked again after chain reorganizations. Large Falcon transactions are supported up to 2 MiB, with Max splitting larger staking transfers into separately reviewed parts. Sending requests change addresses only when needed.
- Delegate coins to the QBitcoin staking service with dedicated ECDSA or Falcon-512 keys within each account. Start in Staking, review the transfer and register through the blockchain without a separate service API. The wallet accepts deposits from 0.001 QBTC on mainnet and 0.001 tQBTC on testnet; acceptance by the staking service is separate from transaction confirmation.

### Changed

- Convert displays clearer information about the amount you receive, protocol fees, timing and when a reverse conversion can no longer be cancelled.

## 1.5.0 — 2026-10-14

### Added

- Import delegated-staking private keys, receive and send from their delegated address, and back up the complete key. Key previews identify the delegate and explain staking maturity.

### Changed

- Keep the wallet list responsive by reading saved delegate details without decoding imported private keys again.
- The sidebar now has a dedicated Lock wallet action at the bottom, with network and Falcon badges removed. Theme controls remain at the top, and release notes are available from Help → What’s new.
- Reduce delays when checking, importing or sending from a private key by decoding its WIF only once per operation.

### Fixed

- Transaction labels are now described as local notes with clear keyboard hints. Escape cancels an edit without saving or closing the transaction drawer, and saved notes appear immediately.
- Convert to BTC excludes maturing coins and coins with unverified maturity from the displayed available balance, so excessive amounts are rejected before review.
- BTC conversion can now start as soon as a deposit appears in the mempool, without waiting for its first confirmation. The conversion balance includes pending deposits.
- Delegate identifiers use the same monospace font as wallet addresses.
- Transaction details display readable operation names for delegated staking scripts.
- Token transfers now exclude frozen token outputs as well as frozen coins used to pay the network fee.
- Completed conversions now show the amount received, destination address and credit time, with an explorer link to the receiving coinbase transaction. Pending conversions retain a clearly labelled source-chain link.
- Settings no longer shows a single address for recovery-phrase wallets, which can contain multiple addresses. Use Receive to view their addresses.
- The Falcon address shortcut now opens Receive with Falcon-512 selected. Wallets containing only a classical key no longer offer this shortcut.
- Imported wallets show the owner's signature algorithm separately from delegated staking, so a long address no longer incorrectly implies Falcon protection.
- Calculate network fees from transaction sizes, accounting for Falcon signatures, destination addresses, token data and conversion reclaim scripts.
- Send, private-key sweeps and coin control show maturing staking funds and their availability time. Automatic selection, including Max without a manual selection, excludes maturing or unverified coins. Manually selected maturing coins show a confirmation delay warning.
- Token transfers correctly fund the network fee when paying it requires several small coin outputs.
- Rejected sends refresh the available coins and require a new review. When submission status is uncertain, checking again looks up or resends the same signed transaction without creating a new transaction ID.
- Send and Convert now reject invalid amounts and amounts above the available balance before review, with clear messages beside the amount field.

### Security

- Clear imported private keys when a wallet session ends, including keys loaded by operations that finish after locking or switching wallets.

### Removed

- Removed the unavailable Electrum server option and its reference from connection settings.

## 1.4.0 — 2026-10-08

### Added

- Read release notes inside the wallet, even offline or before unlocking, from What’s new in the sidebar or Help menu.
- Open transaction details on qbtcscan.org using the Explorer button.

### Fixed

- Transaction history and details now load for wallets receiving staking rewards. Staking rewards are shown separately from transaction fees.

## 1.3.0 — 2026-09-29

Safer backups, more control over sensitive information, and a smoother wallet setup.

### Check your imported wallets

**Save a separate backup for each imported wallet.** Settings → Wallet backup
now shows the backup for the wallet you have selected. Earlier versions always
showed the Main wallet's recovery phrase. That phrase does not restore your
imported wallets: select each one and save its own recovery phrase or private key.

### Backup and privacy

- **The right backup for every wallet.** Imported seed wallets show their own
  recovery phrase and exact BIP39 passphrase; imported keys show their private
  key, signature algorithm, address and network. Watch-only wallets export
  public data for following the same wallet on another device.
- **Secrets appear only when you ask.** Recovery phrases and private keys hide
  after two minutes, when you switch windows, or when you choose Hide now.
  Revealing a backup from Settings always asks for your password.
- **Screen capture protection.** On Windows, the wallet window is excluded from
  screenshots and recordings while a secret is visible. On macOS and Linux,
  a reminder asks you to pause screen sharing and recording first.
- **Fewer clipboard copies.** Recovery phrases and displayed private keys cannot
  be copied or dragged out of the wallet. A pasted private key is cleared from
  the clipboard after import.
- **Automatic locking.** Sleep, screen lock, switching users and closing the
  window lock the wallet. If the window stops responding, it is hidden and
  locked; after a crash, the wallet reopens locked.
- **Password protection.** After three incorrect passwords, further attempts
  have a growing delay of up to 30 seconds. Unlocking, revealing backups and
  changing the password share this limit.
- **Safer password recovery.** Restoring from a recovery phrase replaces the
  existing wallet only after its replacement is complete, then asks you to
  unlock with your new password.

### Improvements

- **A calmer backup check.** Confirming a recovery phrase has no countdown,
  preserves the words you enter while you consult your notes, and checks each
  word after you leave its field.
- **Clearer forms.** Field hints and errors work with screen readers; keyboard
  focus stays visible in Windows High Contrast mode. Long phrases and keys
  expand their fields, and validation waits until you leave a field.
- **Cleaner release menus.** Developer tools, page reload and the macOS
  Services menu are removed from release builds.

### Fixes

- Tall dialogs fit inside the window and scroll, keeping their actions reachable.
- The Max button in Send from a key is aligned with the amount field.
- Coin and transaction labels are saved correctly when using an input method editor.
- An imported wallet's BIP39 passphrase is preserved even when it contains only spaces.
- The Return BTC amount field and its Max button are aligned.

### Existing wallets

Wallets, passwords, contacts and settings carry over without a data migration.

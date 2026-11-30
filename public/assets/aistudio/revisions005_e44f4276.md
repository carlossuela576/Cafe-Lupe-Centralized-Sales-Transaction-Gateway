# Revision 005
## AI Agent Directives (Read First)
> 1. **Context Recollection:** The Fith set of revision instructions, it is a must to retrieve previous context .md files from the brain and assests of the project for proper context. This will align the AI agent properly on the previous/latest state of the project, to the proceeding queries/revisions. This shall enable the Agent to properly plan out changes and refactorizations without being destructive to the entire codebase.
> 2. **Coupling and Context Reliance:** Ensure to work alongside `requirements.md` and `SPEC.md` for full project context and requirements. That will help the Agent to retrieve necessary information to the codebase and impending software architecture. Adjust and update `requirements.md`, `SPEC.md`, `README.md` with regards to the recent changes made.
> 3. **Milestones and State Management:** The Agent shall produce `lastState.md` in the codebase's brain folder after every state changes into the codebase. This will help the Agent to retrieve previous changes quickly in-case the input context window has degraded.
>4. **Unchanged Function State:** For functions that were not in state to be changed in this revision shall remain unchanged. If other functions that were not explicitly stated for change, needs modification due to parallel logical alignment. **ASK FIRST**.

> This set of revisions will delve into problems according to some UI designs concerns on newly established interfaces within the system. Proceedingly addressing functional concerns within, `reservations`, and `calendar`.

## Agent-Skill-Initialization
> Before starting any commits within the project codebase; ensure to initialize and read proprietary or necessary skills to be used and utilize to properly commit quality results for design and system architectural logic.

> Suggested skills: creative designing skills, programming skills, test skills
> 1. Generate properly layout seamlessly matching the overall website design. Before proceeding to programming any logic ensure and iteratively test that design components are within proper layout, interactions, and interface connectivity. Following different design rules.
> 2. After generating proper UI designs proceed with programming, laying out architectural plans properly with proper analyzation on edge cases without recklessly swallowing system exceptions and handling cases properly. Ensure that logics are `compact`, easily `understood by humans` and is `reasonably up to standards` to work properly.
> 3. **Test iteratively (Agentic QA)**. Test proprietary modules, UI interface design, and codebase logic **iteratively**; until modules, logics, edge-cases, and designs are up to frontier standard. If not, improve codebase by going back to step one, up to step 3 once again. When best standards are hit, the iterative lifecycle loop can terminate. Conduct `unit tests` if necessary.


## Per-Interface Revisions
This section will state all interface flaws on functionalities and UI. Problem and solutions will be stated, if edge-case weren't given, come up with a list of possible edge cases and construct a solution from the made edge-case. Refer to -->`Agent-Skill-Initialization`.

### Create Transaction Forms
> 1. `Pickleball, Swimming Pool, KTV Rooms, Billiards, Table Tennis, Parking Lot` must have a `date and time` picker so that `reservations` can be made that reflects on both `transaction ledger` and `centralized calendar`.
```
Problem:
> Given outlet create transaction forms doesn't have any initial date and time of start of events.
> this causes every transaction made to be scheduled for today.
> with the recent implementation of reservations within our system, this system gap must be resolved.

Solution:
> The date and time picker must have a pre-set value of today's date and time.
> when the date and time were set greater than this day (`currentDateTime < setDateTime`) the transaction must automatically be a reservation or a scheduled transaction within the calendar.
> when the date and time were set to the current date and time (currentDateTime == setDateTime) the timer must start (outlets with rolling timers), and the transaction or event must be considered made for TODAY.
    > this must still appear on the centralized calendar.
```

### Calendar and Create Transaction Form Reliance
> 1. Clicking the calendar or a calendar date, the overlay interface must be a selection of outlets first. After outlet selection, the `create transaction form` from the selected outlet must appear.
```
Problem:
> after clicking a calendar date, the system would show its own reservation card.
> this results on events that are only on the calendar not synced to the main transaction ledger.

Solution:
> after clicking a calendar date the system must first show an outlet picker.
    > this will be used to determine what outlet form is to be shown and used.
    > as well as to determine what outlet to register the transaction to.
> after outlet pick the system must shown the create transaction form of the picked outlet.
> this solves the problem of the functional detachment on calendars and transactions
```
> 2. `Add Reservation` button must also have its function the same as to what is describe on `item 1`.

### Reservation List (Outlet : Reservations)
> 1. `Calendar Reservations` card, items inside it must only show upcoming reservations from the `centralized calendar`.
```
> show pending, scheduled, reserved transactions or events that are greater than the current date showCalendarReservations(reservedEvents > currentDate).
> User must be able to search and filter calendar reservations.
    > by name, transaction ID, date, outlet name
> clicking a transaction must display transaction details.
> user must be able to cancel a reservation
    > display a warning prompt first ("Are you sure to cancel this booking?") before fully cancelling a reservation.
    > Warning prompt options : (back, cancel(cancel must be red))
> a cancelled reservation must be removed automatically from the centralized callendar
> user must be able to re-book a reservation (button must be beside cancel)
    > re-booking a reservation must enable the staff to change the date and time of a certain transaction.
    > re-booking must also consider the outlets space availability
```

### Cash Payment Confirmation (Outlet : Accountant)
> 1. Add another state for cash `Deposited`
```
Current State:
> when a cash is confirmed the cash goes into a confirmed state. which then goes into cash_on_hand (the total cash the cafe lupe has currently)

System change:
> Confirmed cash must have an option button that turns a `confirmed` cash state into `deposited` state
    > Name the button `Deposit`
> Cash that are in a `deposited` state must be removed from the value of `cash_on_hand`
```
> 2. **New Global Variable:** Confirmed cash must be stored in cafe lupe's `cash_on_hand` = `a global variable that stores the total amount of cash that are in a confirmed state`
```
> cash_on_hand are the total cash that are in a `confirmed` state
> cash that are in a `deposited` state must be removed in cash_on_hand
```
> 3. Cash that are in a `deposited` state must be removed from `cash_on_hand` and must not be reused within the system anymore.

### Borrow Money (Outlet : Accountant)
> 1. A `per-outlet cash breakdown` from `cash deposit` card must also be shown on top within the `Borrow Money` menu. But instead of each outlet showing the total cash within a certain day, `per-outlet cash breakdown` in `Borrow Money` must display all the total `cash_on_hand` cafe lupe has.
> 2. When a money was borrowed the `per-outlet cash breakdown` in `Borrow Money` menu must also adjust accordingly and explicitly display the money deducted from the outlet.

### Financial Analysis (Outlet : Accountant)
> 1. Change side-bar name to `Revenue Analysis`
> 2. Change header-name from `Financial Analysis Dashboard` to `Revenue Analysis Dashboard`

### Outlets : Pickleball, Billiards, Table Tennis
> 1. Borrowed money transaction must have no timer (null value) and no applicable actions
> 2. Borrowed money transaction must have no `extend` action
> 3. Borrowed money transaction must have no `stop timer` action

### Outlets : Accountant / Admin
> 1. Use UI of `Outlets and Services` in `Accountant` as UI for `Outlets and Services` in `Admin`.
> 2. `Accountant` and `Admin` `Oulets and Services` must have the same UI layout
# Revision 004
## AI Agent Directives (Read First)
> 1. **Context Recollection:** The Fourth set of revision instructions, it is a must to retrieve previous context .md files from the brain and assests of the project for proper context. This will align the AI agent properly on the previous/latest state of the project, to the proceeding queries/revisions. This shall enable the Agent to properly plan out changes and refactorizations without being destructive to the entire codebase.
> 2. **Coupling and Context Reliance:** Ensure to work alongside `requirements.md` and `SPEC.md` for full project context and requirements. That will help the Agent to retrieve necessary information to the codebase and impending software architecture. Adjust and update `requirements.md`, `SPEC.md`, `README.md` with regards to the recent changes made.
> 3. **Milestones and State Management:** The Agent shall produce `lastState.md` in the codebase's brain folder after every state changes into the codebase. This will help the Agent to retrieve previous changes quickly in-case the input context window has degraded.
>4. **Unchanged Function State:** For functions that were not in state to be changed in this revision shall remain unchanged. If other functions that were not explicitly stated for change, needs modification due to parallel logical alignment. **ASK FIRST**.

## Important Note (Major System Update)
This revision (`revision004`) instruction will cover **major system updates** within the system. The Agent must be initialized and ready for major architectural changes within the system on both **front-end** and **back-end** systems. As to how things usually go, upon analyzation on the instructions for change. Propose an implementation plan to be approved. As an agent you must be precise on the architectural logic with proper edge case handling, and seamless integration of new system updates; as much as possible avoiding destructive implementations.

---

### General Changes (migrations and additional features)

#### Role Migration and Implementation
> 1. **Front-desk** role as the admin will now be removed.
> 2. **Create new role**: `admin` **Level of Access**: `admin`, `access to different interface`
```
Description : admin
> The new admin role will be managed and handled by the 'Cafe Lupe' admin, this would enable this role to possess admin privileges across the system.
> admin's interface must be able to enter different interfaces of each outlets, both unified outlets and independent outlets.
> The admin must be able to view, and create transactions to each outlets and view their proprietary transaction master ledgers.
> The admin should posses the ability to Approve accounts (`Account Approvals`)
> When `admin` is entering a specified outlet or role, admin should be able to posses the functions, activities, and level of access of the chosen role.
> While conducting any activities, all the changes made by the admin must be in-sync throughout the system. (high-level of access)
> Admin's `role impersonation` must not be a simulated interface. All changes must sync throughout the database under admin's credentials.
> Changes on other modules in the system must also reflect to Admin.
```
> 3. **Create new role**: `reservations` **Level of Access**: `calendar events`, `calendar event records`, `ability to only modify centralized calendars and syncronize across outlets`
```
Description : reservations
> The reservations role must only be able to modify the centralized calendar.
> There should be no `reservations` role filter in the calendar role filter selection.
> reservations must also be able to filter the calendar from `General` to filtering into different outlets.
> Other outlets would still have access to add reservations and to modify the centralized calendar. 
> Adding this role is only a separation of concern with regards to staffs that should only have a level of access on calendar modification. **This should not revoke calendar editing access to other outlets.**

Actions : reservations
> add reservation
> cancel reservation
> re-book

Conditional Access : reservations
> reservations must have access to `create transaction` forms interface of different outlets.
    > By the given condition, this indicates that upon calendar reservation, transactions must be in-sync alongside with it.
    > Upon reservation `transaction` must be created in real-time.
    > `reservation` must have the option to choose, pay-later, down-payment, or full-payment
        > Only full-payment shall posses a state of `paid` after reservation/transaction confirmation.
> Outlet chosen by `reservations` == outlet to be referenced and shown in transaction details
    > Outlet chosen must also be the main entry point for transaction (partial access)
> reservations must choose an outlet first. From that choice, a create transaction form type will be determined to be shown.
> `reservations`, `calendar`, and `transactions` must be in-sync
```

#### Immutable Transactions and Transaction Handler Credential Handling
> 4. revoke `void` functionality on `Paid` transactions. No one should be able to `void` a `Paid` transaction.
> 5. remove `edit` functionality on **ALL** transactions. No one should be able to `edit` a transaction. This violates a rule for data integrity.
> 6. Name of transaction handler (`Handled By`) should not be *manipulable*, and must be immutable; parameter must be referenced from the credentials of the logged-in staff.

#### Outlet Migration & Merging
> 7. `Parking-Lot Outlet` will now be a standalone outlet outside of `Front-Desk`.
``` 
> add own log-in credentials for Parking-Lot 
```
> 8. `Gym Outlet` will now be a merged outlet inside `Front-Desk`; replacing parking-lot outlet.
> 9. From `Front-Desk` interface, migrate functionality and access of `Outlets and Services`, `Account Approvals` side-bar menu to `Accountant` and `Admin` interface.

#### New Interface Initialization
> 10. Construct interface for `admin` role.
> 11. Construct interface for `reservations` role.
> 12. Establish interface for `General View Log-in`.
```
Description : General View Log-in
> A general view read-only interface for all staff of different outlets.
> the interface must offer a quick-view of the most necessary information across the system.
    > cards and information must strictly only include: Pending Rolling Timers, Available tables/rooms on each outlets, Centralized Calendar.
> Below `Check Approval Status by Email` should situate another option named `Overview Log-in`.
    > `Overview Log-in` should lead to a separate log-in interface.
    > this log-in interface should not be an RBAC, the log-in should only check whether staff log-in credentials exists in the database.
        > if staffAccount == exists (allow Overview Log-in entry)
        > if staffAccount != exists (do not allow Overview Log-in entry)
> module file directory must be in `src/components/overview/ReadOnlyDashboard.tsx`
```

#### Pickle Ball, Billiards, Table Tennis Additional Timer Integration
> 13. The timer shall also explicitly state on what time the timer should end. 
```
modal: `TimerEndDisplay`
```
> 14. `TimerEndDisplay` should be Local Philippine Time Basis.
> 15. `TimerEndDisplay` should be displayed alongside `Remaining Session Time`

---

### Authentication (Forgot Password)
> 1. Include a `ForgotPassword` option in the log-in interface.
```
> upon clicking `ForgotPassword` the user should be taken into the Forgot Password interface containing email input parameter.
```
> 2. In `ForgotPassword` include email input for staff.
```
> the system should verify if the entered email exists within the system database.
    > if email == exists (provide OTP for password change)
    > if email != exits (provide a warning message "This email doesn't exist")
```
> 3. The system shall provide a valid OTP. If account (email) existence is validated.
```
> The OTP is supposedly to be sent to the staff's e-mail. But for the sake of prototyping, use `window.alert()` global alert method to display an 8-digit (number only) OTP.
> ONLY FOR PROTOTYPING. You may use a random number generator `Math.random()` to generate a temporary OTP value. This implementation will change in the future.
    > Store the generated OTP in a variable `otpTemp`. To be compared against the user input value. 
```
> 4. After account (email) existence is validated. The interface must change into an OTP input field card. With `auto-submit` function when the required 8-digit field were fulfilled.
```
> the input fields should only handle numerical values. One digit per box.
    > After one digit was put, automatically switch or jump to another focus box.
> when characters are forced to be put. System must not respond and hold-back character input values.
> When all fields are fulfilled (focus boxes). The interface must auto submit the value without the need for buttons.
    > if `wrong OTP`, auto clear (`autoClearField()`) the field boxes and retry.
        > UI concern: box outline must turn red for 2 seconds and field must subtly shake for 2-seconds and turn back into its original state; to depict a visual cue that the submitted value has failed.
    > if `correct OTP`, then proceed to the interface that would allow the user to change their password
        > `newPassword(userInput);`
```
> 5. Compare generated OTP against user input OTP for validation.
```
> if `generatedOTP == userInputOTP` : boolean `allowPasswordChange = true;`
    > then proceed to user change password interface.
```
> 6. The system must handle edge-cases properly and must never implicitly swallow unhandled exceptions/errors.
> 7. refer to `otpState_UI_reference.png` for input field UI reference.
> 8. File directory for `ForgotPasswordView` : `src/components/auth/ForgotPasswordView.tsx`
> 9. File directory for `OTPConfirmationView` : `src/components/auth/OTPConfirmationView.tsx`
> 10. File directory for OTP logic : `src/utils/OTPAlgo.ts`

---

### Front-Desk

#### Component Migrations UI
> 1. Header cards `all outlets today`, `pending accounts`, `pending balances` must be migrated to `master ledger` interface.
> 2. remove `managed outlets` header card. **reason:** unnecessary information, causing visual clutter.
> 3. other KPI cards `outstanding balances, collection rate, average ticket, top outlet, top outlet sales, sales distribution, 7-day sales trend` must also be migrated to `master ledger` interface.
> 4. As well as the `hide values` function be migrated to `master ledger`. Include the price values to be hidden in `central transactions`.

#### New Front-Desk Function (Initialization)
> 5. A functionality that displays the availability of a room, table, events place on outlets : `Billiards, Hostel, KTV Rooms, Pickleball Courts, Table tennis`
> 6. When an event or a transaction is ongoing the `space` or `place` must be marked as `occupied`.
```
> When a specific countdown timer or date range has come to an end, only the place or space must be marked as free or un-occupied.
> When a specific place is in the process of occupation. When creating a transaction, that specific place must not be available from the drop-down menu.
    > when un-occupied, the place must come back to the drop-down menu.
> Include check-in and check-out time to transaction forms that required check-in and check-out dates.
    > this improves specificity onto when a room or a place must be marked as un-occupied.
```
> 7. Available `space` or `places` on each outlet applicable, should also be visible in the dashboards as cards.
> 8. `space` / `places` status must be updated in real-time upon transaction commit or change in state.
> 9. `Pickleballs courts, Billiards, Table Tennis` Must all be an upfront payment. A downpayment must not be allowed.
```
> remove payment arrangement options on the given outlets
> lock the payment arrangements within upfront payment
> when cash/qrph payment is cancelled. the transaction must be voided immediately
```

---

### Accountant

#### Migration and Adjustments
> 1. `Approvals` and `outlets` will be migrated into the `Accountant` interface.
> 2. `Accountant` and `Admin` must posses the ability to `accept`, `reject` new accounts.
> 3. `Accountant` and `Admin` must posses the ability to `delete` accounts (in-case of staff/employee termination/resignation)
> 4. `Cash Payments to Confirm` must have its own dedicated side-bar menu. Side-bar menu should be named `Cash Confirm`.
```
> Cash payments to confirm should also have a search feature to filter the list of transactions.
```
> 5. `Approvals` must contain `account approval, void request approval`. No more `edit request approval`.
> 6. Accountant must also have a `Dashboard` side-menu option.
```
> Inside the dashboard the accountant must have the following:
    > Master Ledger of transactions
    > Centralized Calendar
```

#### AI Suite Rework
> 7. Turn the title for `Deposit Validation` into `Cash Deposit Validation`.
> 8. Dump all the functionalities of `Deposit Validation` and replace it with the functionalities of `Financial Reconciliation`.
```
> `Financial Reconciliation` is now obsolete and will be removed from the system.
    > But its functionalities will migrate into `Deposit Validation`
    > Deposit validation will stay as `Cash Deposit Validation`
```
> 9. A re-work on on the `Cash Deposit Validation` functionality (former `Financial Reconciliation`) includes the following.
```
Major Rework : Cash Deposit Validation (Former Financial Reconciliation)
> The Accountant should be able to search for different transactions based on different attributes. And this is an adittional filter aside from the picked dates.
    > Search filter attributes : ID, customer, service, amount, status, and time
> Below the outlet names must display the total of all transaction based on the input filters given.
    > the total field must be fixed and adjust realtime.
> beside the total is an input field for the accountant to type the total that the accountant have reconciliated.
    > the total field (fixed) and the total from the accountant (input) must be compared to each other and produce a result real-time
        > the result must be either `balanced` meaning that the total fixed matches the total input from accountant.
        > `+ [the amount of conflict value]` if the total fixed is less than the total input from accountant.
        > `- [the amount of conflict value]` if the total fixed is more that the total input from the accountant.
> The accountant must also be able to upload an image document of the deposit slip.
    > the AI agent should detect the total from the deposit slip and pre-fill the accountant total input field based on the data retrieved from the image document.
    > the accountant should still be able to adjust the input field in-case of a faulty detection.
    > the deposit slips should also be stored in the database. The admin must be able to view the respective uploaded deposit slips with its dedicated time-stamps.
```

#### Additional Global Transaction Feature (Money Borrowing)
> 1. The accountant should be able to borrow money from a specific chosen outlet.
> 2. Outlet chosen chosen to be borrowed onto must have their total lessed and the total money borrowed must be displayed alongside with it especially when viewing in `Deposit Validation`
```
Scenario : Money Borrowing
> Accountant borrowed 100 pesos from pickleball.
> In Deposit Validation when the total of pickleball is viewed there must be an indication that a certain value was borrowed.
> for example (Total Sales: 1,250(-100)). 1,350 was the original total value
    > this is to indicate and remind the accountant that a sum of money was borrowed from that outlet.


Edge Case : How is should the comparison in `Cash deposit validation` must work now? should it be compared against the original value or the borrowed money aletered value?
> The comparison must be based on the borrowed money altered value.

Reason:
> To remind the accountant that there are still a sum of money that should be reimbursed.
```
> 3. Within the transaction `Master Ledger` the accountant must be able to choice a button that reimburses the borrowed amount. **button name:** `reimburse`
> 4. Borrowing must appear in the transactions `master ledger` and the affected/chosen outlet
```
> the transaction must appear as subtle red with a negative(-) value displaying the borrowed amount of the accountant.
> the accountant must have a `note` input field that a reason for borrowing can be put.
```
> 5. Borrowing must have a side-bar menu named `Borrow Money`
> 6. The system must handle edge-cases properly and must never implicitly swallow unhandled exceptions/errors.

---

### Events & Location Rentals

#### Create Transaction Form Rework
> 1. The create transaction form must be changed into the following set of input parameters.
```
General Note : All input must be manually typed, except `Venue, time range, specific time start, and event date`
Input Parameters are the following:
    > Contact Person
    > Number of pax (int)
    > Mobile number
    > Email address (regex : email set-up)
    > Event
    > Time Range (should have a time picker for both start time and end time)
    > Specific time start (a time picker for start time)
    > Event date (date picker)
    > Venue (drop-down menu)
        > KTV1, KTV2, KTV4, Billiards, Spin Room, Dine-in Area
    > Category of what the client wants
    > List of what the client want for food and bevarage (state in the input label to separate items using commas)
```
> 2. Must be able to download a pdf file based on the input. System must parse input data properly for pdf export.
> 3. PDF export will be used as a contract.
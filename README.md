# playbill
Playbill generates Mermaid diagrams for Playwright scripts

# Example

These were generated from the scripts in the demo directory

```bash
node playbill.js demo/
```

## Contents

- [Contact form](#contact-form)
- [Shopping cart](#shopping-cart)
- [To-do list](#to-do-list)
  - [Filters](#filters)

## Contact form

```mermaid
flowchart TB
classDef act fill:#EEEDFE,stroke:#534AB7,color:#3C3489
classDef chk fill:#E1F5EE,stroke:#0F6E56,color:#085041
classDef turn font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333
subgraph T1["sending a message shows a confirmation"]
direction TB
subgraph T1_r0[" "]
direction LR
T1_s((Start)) --> T1_0["Open /contact"]:::act --> T1_1["Type 'sam@example.com' into 'Email'"]:::act --> T1_2["Type 'Hello there!' into 'Message'"]:::act --> T1_3["Click 'Send' button"]:::act --> T1_4(["'Thanks, we got your message' is shown?"]):::chk --> T1_turn0(("↴")):::turn
end
subgraph T1_r1[" "]
direction LR
T1_e((Pass))
end
T1_r0 ~~~ T1_r1
end
subgraph T2["a missing email shows an error"]
direction TB
subgraph T2_r0[" "]
direction LR
T2_s((Start)) --> T2_0["Open /contact"]:::act --> T2_1["Type 'Hello there!' into 'Message'"]:::act --> T2_2["Click 'Send' button"]:::act --> T2_3(["'Please enter your email' is shown?"]):::chk --> T2_4(["Page address ends with /contact?"]):::chk --> T2_turn0(("↴")):::turn
end
subgraph T2_r1[" "]
direction LR
T2_e((Pass))
end
T2_r0 ~~~ T2_r1
end
T1 ~~~ T2
style T1_r0 fill:none,stroke:none
style T1_r1 fill:none,stroke:none
style T1 fill:#F1F1EF,stroke:#C8C8C8
style T2_r0 fill:none,stroke:none
style T2_r1 fill:none,stroke:none
style T2 fill:#F1F1EF,stroke:#C8C8C8
```

## Shopping cart

```mermaid
flowchart TB
classDef act fill:#EEEDFE,stroke:#534AB7,color:#3C3489
classDef chk fill:#E1F5EE,stroke:#0F6E56,color:#085041
classDef turn font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333
subgraph T1["a new visitor starts with an empty cart"]
direction LR
T1_s((Start)) --> T1_0["Open /shop"]:::act --> T1_1(["'cart-count' item says '0'?"]):::chk --> T1_e((Pass))
end
subgraph T2["adding a product updates the cart count"]
direction LR
T2_s((Start)) --> T2_0["Open /shop"]:::act --> T2_1["Click 'Add Blue Mug to cart' button"]:::act --> T2_2(["'cart-count' item says '1'?"]):::chk --> T2_e((Pass))
end
subgraph T3["changing the quantity updates the total"]
direction TB
subgraph T3_r0[" "]
direction LR
T3_s((Start)) --> T3_0["Open /shop"]:::act --> T3_1["Click 'Add Blue Mug to cart' button"]:::act --> T3_2["Click 'Cart' link"]:::act --> T3_3["Type '3' into 'Quantity'"]:::act --> T3_4(["'cart-total' item contains '$36.00'?"]):::chk --> T3_turn0(("↴")):::turn
end
subgraph T3_r1[" "]
direction LR
T3_e((Pass))
end
T3_r0 ~~~ T3_r1
end
subgraph T4["checking out with a full form shows a thank-you page"]
direction TB
subgraph T4_r0[" "]
direction LR
T4_s((Start)) --> T4_0["Open /shop"]:::act --> T4_1["Click 'Add Blue Mug to cart' button"]:::act --> T4_2["Click 'Cart' link"]:::act --> T4_3["Click 'Check out' button"]:::act --> T4_4["Fill in the delivery form"]:::act --> T4_turn0(("↴")):::turn
end
subgraph T4_r1[" "]
direction LR
T4_5["Choose 'Standard' in 'Delivery speed'"]:::act --> T4_6["Untick 'Send me updates'"]:::act --> T4_7["Click 'Place order' button"]:::act --> T4_8(["Page address ends with /thank-you?"]):::chk --> T4_9(["'Thanks for your order!' heading is shown?"]):::chk --> T4_e((Pass))
end
T4_r0 ~~~ T4_r1
end
subgraph T5["the #quot;Place order#quot; button stays off until the form is filled in"]
direction TB
subgraph T5_r0[" "]
direction LR
T5_s((Start)) --> T5_0["Open /shop/checkout"]:::act --> T5_1(["'Place order' button cannot be used?"]):::chk --> T5_2["Type 'Sam Rivera' into 'Name'"]:::act --> T5_3["Type '12 Oak Street' into 'Address'"]:::act --> T5_4(["'Place order' button can be used?"]):::chk --> T5_turn0(("↴")):::turn
end
subgraph T5_r1[" "]
direction LR
T5_e((Pass))
end
T5_r0 ~~~ T5_r1
end
T1 ~~~ T2 ~~~ T3 ~~~ T4 ~~~ T5
style T1 fill:#F1F1EF,stroke:#C8C8C8
style T2 fill:#F1F1EF,stroke:#C8C8C8
style T3_r0 fill:none,stroke:none
style T3_r1 fill:none,stroke:none
style T3 fill:#F1F1EF,stroke:#C8C8C8
style T4_r0 fill:none,stroke:none
style T4_r1 fill:none,stroke:none
style T4 fill:#F1F1EF,stroke:#C8C8C8
style T5_r0 fill:none,stroke:none
style T5_r1 fill:none,stroke:none
style T5 fill:#F1F1EF,stroke:#C8C8C8
```

## To-do list

```mermaid
flowchart TB
classDef act fill:#EEEDFE,stroke:#534AB7,color:#3C3489
classDef chk fill:#E1F5EE,stroke:#0F6E56,color:#085041
classDef turn font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333
subgraph T1["adding an item shows it in the list"]
direction LR
T1_s((Start)) --> T1_0["Open /todos"]:::act --> T1_1["Type 'Buy milk' into 'What needs doing?'"]:::act --> T1_2["Press Enter"]:::act --> T1_3(["'Buy milk' is shown?"]):::chk --> T1_e((Pass))
end
subgraph T2["ticking an item marks it as done"]
direction TB
subgraph T2_r0[" "]
direction LR
T2_s((Start)) --> T2_0["Open /todos"]:::act --> T2_1["Type 'Walk the dog' into 'What needs doing?'"]:::act --> T2_2["Press Enter"]:::act --> T2_3["Tick 'Walk the dog' checkbox"]:::act --> T2_4(["'Walk the dog' checkbox is ticked?"]):::chk --> T2_turn0(("↴")):::turn
end
subgraph T2_r1[" "]
direction LR
T2_5(["'0 items left' is shown?"]):::chk --> T2_e((Pass))
end
T2_r0 ~~~ T2_r1
end
subgraph T3["deleting an item removes it"]
direction TB
subgraph T3_r0[" "]
direction LR
T3_s((Start)) --> T3_0["Open /todos"]:::act --> T3_1["Type 'Call the bank' into 'What needs doing?'"]:::act --> T3_2["Press Enter"]:::act --> T3_3["Point at 'Call the bank'"]:::act --> T3_4["Click 'Delete' button"]:::act --> T3_turn0(("↴")):::turn
end
subgraph T3_r1[" "]
direction LR
T3_5(["No 'Call the bank' on the page?"]):::chk --> T3_e((Pass))
end
T3_r0 ~~~ T3_r1
end
T1 ~~~ T2 ~~~ T3
style T1 fill:#F1F1EF,stroke:#C8C8C8
style T2_r0 fill:none,stroke:none
style T2_r1 fill:none,stroke:none
style T2 fill:#F1F1EF,stroke:#C8C8C8
style T3_r0 fill:none,stroke:none
style T3_r1 fill:none,stroke:none
style T3 fill:#F1F1EF,stroke:#C8C8C8
```

### Filters

```mermaid
flowchart TB
classDef act fill:#EEEDFE,stroke:#534AB7,color:#3C3489
classDef chk fill:#E1F5EE,stroke:#0F6E56,color:#085041
classDef turn font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333
subgraph T1["#quot;Done#quot; shows only finished items"]
direction TB
subgraph T1_r0[" "]
direction LR
T1_s((Start)) --> T1_0["Open /todos"]:::act --> T1_1["Type 'Water plants' into 'What needs doing?'"]:::act --> T1_2["Press Enter"]:::act --> T1_3["Type 'Pay rent' into 'What needs doing?'"]:::act --> T1_4["Press Enter"]:::act --> T1_turn0(("↴")):::turn
end
subgraph T1_r1[" "]
direction LR
T1_5["Tick 'Pay rent' checkbox"]:::act --> T1_6["Click 'Done' link"]:::act --> T1_7(["Page address ends with /todos/done?"]):::chk --> T1_8(["'Pay rent' is shown?"]):::chk --> T1_9(["'Water plants' is not shown?"]):::chk --> T1_e((Pass))
end
T1_r0 ~~~ T1_r1
end
subgraph T2["#quot;All#quot; shows everything again"]
direction LR
T2_s((Start)) --> T2_0["Open /todos/done"]:::act --> T2_1["Click 'All' link"]:::act --> T2_2(["Page address ends with /todos?"]):::chk --> T2_e((Pass))
end
T1 ~~~ T2
style T1_r0 fill:none,stroke:none
style T1_r1 fill:none,stroke:none
style T1 fill:#F1F1EF,stroke:#C8C8C8
style T2 fill:#F1F1EF,stroke:#C8C8C8
```

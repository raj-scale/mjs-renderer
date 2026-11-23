# Objective
Design and build a product that will allow me to present a mermaid JS diagram in steps e.g., refer to the following sample:

```mermaid
flowchart TD                                    
    A([A: Start]) --> B[B: Receive request]     # group-1
    B --> C{C: Valid input?}                    # group-2
    C -- Yes --> D[D: Process request]          # group-5
    C -- No --> E[E: Show error]                # group-3
    E --> B                                     # group-4
    D --> F{F: Success?}                        # group-5
    F -- Yes --> G[G: Return result]            # group-7
    F -- No --> H[H: Log failure]               # group-6
    H --> E                                     # group-6
    G --> I([I: End])                           # group-8
```

I should be able to group the elements as depicted in comments in the diagram. 
The diagram will be rendered step-wise, with every click the next in squence group will be rendered.

# Thoughts on implementation.
* Built as a local web application
* Setup screen
    - takes as input the mermaid JS diagram
    - user is able to select elements in the diagram and create groups
    - user is able to re-sequence by dragging and dropping groups in an animator panel
    - user can also add narration notes for each group
    - user can add references to the diagram 
* Player screens
    - divided into 2 screens to be rendered on 2 different monitors
        - control screen shows the presenter the groups, next/previous keys for presenting, narration notes etc
        - presentation screen is scrollable canvas that with unlimited space. Video recording will be dor this screen.

# Example flow
* Refer to example mermaid JS under objective section
* Assume that groups were created using the sontrol screen
* When presenter screen is launched
    - Control screen shows the fully rendered mermaid and partially rendered mermaid JS
    - Control screen has the next/prev button that allows user to control the rendering
    - Control screen shows the narration for the currently active group
    - Presenter screen shows the rendered mermaid diagram up to the secquence controlled in the control screen

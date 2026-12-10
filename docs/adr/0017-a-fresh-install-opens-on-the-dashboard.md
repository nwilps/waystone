# A fresh install opens on the dashboard

*Decided 2026-12-09 by Noah. Adds to ADR-0012 and ADR-0015.*

**The app always opens on the dashboard,** a fresh install included, so the shape of the whole app
is visible before the first meeting. The first meeting (the onboarding, ADR-0012) is started from
there.

**Until the first meeting is finished,** the greeting is just "Welcome!", with no name. The
check-in, the week counts and the calendar are empty and nothing can be logged; Signals shows that
there are none yet. Add task is hidden, since tasks belong to areas the first meeting sets up.
Settings and the Past view open, with plain empty states; areas, goals and Signals are set up at
the first meeting, not in Settings. Nothing that needs the first meeting's data is offered: it is
hidden or disabled quietly, never explained with a toast.

**Where the countdown goes,** a button: "Start your first meeting", or "Carry on with your first
meeting" once it has begun. Like any meeting, the onboarding can be left for now at any step and
carries on at that exact step (ADR-0014).

# Installing the Waystone beta

Thanks for trying Waystone. This is a beta: it works, but it isn't signed by Apple or Microsoft yet
(that costs money and comes later), so your computer will warn you the first time you open it. The
steps below get past that once; after that it opens like any other app.

Noah will send you the download link.

## On a Mac

Works on every Mac with Apple Silicon (M1 and later) or an Intel chip: it's the same download.

1. Download the file ending in **`.dmg`** and open it.
2. Drag **Waystone** onto the **Applications** folder in the window that appears.
3. Open Waystone from Applications. The first time, macOS says it can't check the app and won't
   open it. Click **Done** (or **OK**).
4. Open **System Settings ▸ Privacy & Security**, and scroll down to the **Security** section.
   There is a line about Waystone being blocked. Click **Open Anyway** beside it.
5. Confirm with your Mac's password (or Touch ID).
6. Open Waystone again and click **Open**. From now on it opens normally.

On macOS Sequoia (15) and later, right-clicking the app and choosing Open no longer gets past the
warning: use **Open Anyway** as above.

## On Windows

1. Download the file ending in **`-setup.exe`** and run it.
2. Windows may say **"Windows protected your PC"**. Click **More info**, then **Run anyway**.
3. The installer asks a couple of questions; the answers it suggests are fine. It installs for you
   alone, so it doesn't need an administrator password.
4. Open Waystone from the Start menu.

## Updates

Waystone never goes online by itself. To look for a new version, open **Settings** and scroll to
**Updates**. It shows the version you have, and a small button with **two curved arrows**: click it
to check.

If there is a newer version, a second button appears beside it, an **arrow pointing down into
a tray**. Click it, and Waystone:

1. downloads the new version,
2. saves anything you're in the middle of typing,
3. makes a backup copy of all your data, and checks the copy is whole,
4. installs the new version and opens it again.

If the backup can't be made, nothing is installed and Waystone says so. An update only replaces the
app; it never touches your data.

## Your data

Everything you write in Waystone stays on your computer, in one folder of its own, separate from
the app:

- **Mac:** your home folder's `Library/Application Support/com.nwilps.waystone`
- **Windows:** `C:\Users\<your name>\AppData\Local\com.nwilps.waystone`

**Settings ▸ Backups ▸ Open data folder** opens it for you. Waystone keeps its own backup copies in
there (one a day, and one before each update), and **Back up** in the same place saves a copy of
everything wherever you like. Meeting reports are saved as files in the folder you choose in
**Settings ▸ Reports**.

Installing a new version, or installing Waystone again, leaves that folder alone. If you ever
uninstall Waystone on Windows, it offers to "Delete the application data": leave that box
unticked to keep your data.

If you close Waystone in the middle of a meeting, nothing is lost: open it again and continue the
meeting from the dashboard, where you left off.

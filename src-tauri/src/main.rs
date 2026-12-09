// Prevents a console window opening alongside the application on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    waystone_lib::run()
}

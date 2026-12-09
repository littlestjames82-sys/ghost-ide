#!/usr/bin/env node
// {{name}} - a dependency-free Node CLI.
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith("-")) || "world";
const shout = args.includes("--shout");
const msg = "hello, " + name;
console.log(shout ? msg.toUpperCase() : msg);

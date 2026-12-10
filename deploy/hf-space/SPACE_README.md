---
title: SiteSync Demo
emoji: 🏗️
colorFrom: green
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# SiteSync (Baas.ai) demo

A supervisor records a short walk-and-talk video; Gemini turns it into a site diary, defects, attendance and a weekly pay sheet that people confirm.

**Demo accounts** (password `demo1234`): `supervisor1@demo.test`, `supervisor2@demo.test`, `engineer@demo.test`, `owner@demo.test`, `admin@demo.test`.

This demo runs on the Firebase emulators inside one container. All data is test data, kept in memory, and resets when the Space restarts. AI analysis is limited to a few videos per hour.

Code: https://github.com/intelli-collective/bassAI

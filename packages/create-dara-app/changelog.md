---
title: Changelog
---

## 1.31.0

- The starter app shows how to enable theme switching. Its icons, badges and source code follow the app theme.

## 1.30.0

- Breaking: dropped support for Python 3.10 and now generate projects requiring Python `>=3.11,<3.15` with a `mise.toml` pinned to Python 3.11.

## 1.29.11

- `create-dara-app` now generates uv-compatible projects instead of Poetry projects. The scaffolded `pyproject.toml` uses a standard Hatchling build backend with a `dependency-groups` dev section, dependencies are installed with `uv sync --locked --all-groups` when available (falling back to `pip`), a `mise.toml` ships with lint/type-check/build/run tasks, and the `--packaging pip|poetry` flag has been removed.

## 1.0.0-a.2

- Added a `--packaging` flag, which accepts `poetry` or `pip` as values. This flag allows you to choose the packaging tool to use when scaffolding your project. Defaults to `poetry`. If `poetry` is not installed, it display a warning and fall back to `pip`.

## 1.0.0-a.1

- Initial release

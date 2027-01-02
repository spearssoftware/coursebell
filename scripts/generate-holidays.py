#!/usr/bin/env python3
"""Generate assets/holidays.json from the `holidays` package.

For every supported country: nationwide public holidays (no subdivision),
named in US English where the country offers it, otherwise in its default
language. Observed dates are included where the data has them.

Run in a throwaway virtual environment, once a year:

    python3 -m venv /tmp/holidays-venv
    /tmp/holidays-venv/bin/pip install -r scripts/requirements-holidays.txt
    /tmp/holidays-venv/bin/python scripts/generate-holidays.py

By default it covers the current year through three years ahead; pass
--from and --through to choose other years.
"""

import argparse
import datetime
import json
import os

import holidays
import pycountry

OUTPUT = os.path.join(os.path.dirname(__file__), "..", "assets", "holidays.json")


# Codes the holidays package uses that are not in ISO 3166.
EXTRA_NAMES = {"XK": "Kosovo"}


def country_name(code: str) -> str:
    if code in EXTRA_NAMES:
        return EXTRA_NAMES[code]
    country = pycountry.countries.get(alpha_2=code)
    if country is None:
        raise SystemExit(f"pycountry has no country {code}; add a name for it to this script")
    return getattr(country, "common_name", None) or country.name


def public_holidays(code: str, years: range) -> list[list[str]]:
    languages = holidays.country_holidays(code).supported_languages or ()
    language = "en_US" if "en_US" in languages else None
    entries = holidays.country_holidays(
        code,
        years=years,
        categories=(holidays.PUBLIC,),
        language=language,
    )
    return [[day.isoformat(), name] for day, name in sorted(entries.items())]


def main() -> None:
    this_year = datetime.date.today().year
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--from", dest="start", type=int, default=this_year)
    parser.add_argument("--through", dest="end", type=int, default=this_year + 3)
    args = parser.parse_args()
    years = range(args.start, args.end + 1)

    countries = {}
    for code in sorted({entry[1] for entry in holidays.registry.COUNTRIES.values()}):
        entries = public_holidays(code, years)
        if not entries:
            continue
        countries[code] = {"name": country_name(code), "h": entries}
        # Some countries' rules stop early (lunar dates published a few years
        # ahead), so record where their data really ends.
        last_year = int(entries[-1][0][:4])
        if last_year < args.end:
            countries[code]["through"] = f"{last_year}-12-31"

    data = {
        "generated": datetime.date.today().isoformat(),
        "through": f"{args.end}-12-31",
        "source": f"holidays {holidays.__version__} (MIT)",
        "countries": countries,
    }
    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")

    size = os.path.getsize(OUTPUT)
    print(f"{len(countries)} countries, {size / 1024:.0f} KiB, {args.start}-{args.end} -> {os.path.relpath(OUTPUT)}")


if __name__ == "__main__":
    main()

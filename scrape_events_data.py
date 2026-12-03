"""Static tables for scrape-events.py: month names, the events to scrape and where to find them on the page.

Add or change an event here; the parsing logic lives in scrape-events.py.
"""

MONTH_NUMS = {
    'january': 1,
    'february': 2,
    'march': 3,
    'april': 4,
    'may': 5,
    'june': 6,
    'july': 7,
    'august': 8,
    'september': 9,
    'october': 10,
    'november': 11,
    'december': 12,
}

# Events with per-date pricing (scraped from "$X for Month D" bullet lists)
PER_DATE_EVENTS = {
    "Mickey's Not-So-Scary Halloween Party": {
        'heading': "Mickey's Not-So-Scary Halloween Party",
        'park': 'Magic Kingdom',
        'requiresTicket': True,
    },
    "Mickey's Very Merry Christmas Party": {
        'heading': "Mickey's Very Merry Christmas Party",
        'park': 'Magic Kingdom',
        'requiresTicket': True,
    },
    'Disney Jollywood Nights': {
        'heading': 'Disney Jollywood Nights',
        'park': 'Hollywood Studios',
        'requiresTicket': True,
    },
    'Disney H2O Glow After Hours': {
        'heading': 'Disney H2O Glow After Hours',
        'park': 'Typhoon Lagoon',
        'requiresTicket': True,
    },
}

# Events identified by date ranges in body text (no per-date pricing)
DATE_RANGE_EVENTS = [
    {
        'heading': 'Walt Disney World Marathon Weekend',
        'name': 'Walt Disney World Marathon Weekend',
        'park': None,
        'requiresTicket': True,
        'priceNote': 'Registration required',
    },
    {
        'heading': 'Epcot International Festival of the Arts',
        'name': 'Epcot International Festival of the Arts',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
    {
        'heading': 'Puzzlehop Hollywood Studios',
        'name': 'Puzzlehop Hollywood Studios',
        'park': 'Hollywood Studios',
        'requiresTicket': True,
        'priceNote': '$266.25/team (up to 4)',
    },
    {
        'heading': 'Disney Princess Half Marathon Weekend',
        'name': 'Disney Princess Half Marathon Weekend',
        'park': None,
        'requiresTicket': True,
        'priceNote': 'Registration required',
    },
    {
        'heading': 'Epcot International Flower and Garden Festival',
        'name': 'Epcot International Flower & Garden Festival',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
    {
        'heading': 'runDisney Springtime Surprise Weekend',
        'name': 'runDisney Springtime Surprise Weekend',
        'park': None,
        'requiresTicket': True,
        'priceNote': 'Registration required',
    },
    {
        'heading': 'Epcot International Food and Wine Festival',
        'name': 'Epcot International Food & Wine Festival',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
    {
        'heading': 'Disney Wine & Dine Half Marathon Weekend',
        'name': 'Disney Wine & Dine Half Marathon Weekend',
        'park': None,
        'requiresTicket': True,
        'priceNote': 'Registration required',
    },
    {
        'heading': 'Epcot International Festival of the Holidays',
        'name': 'Epcot International Festival of the Holidays',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
]


# Concert series whose section has an <li> lineup ("March 5-7: The Music of ABBA").
# One calendar entry per night, named "<series>: <act>". Year comes from the page
# text, so next season's lineup is picked up automatically once the page updates.
LINEUP_EVENTS = [
    {
        'heading': 'Eat to the Beat Concerts',
        'series': 'Eat to the Beat',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
    {
        'heading': 'Garden Rocks Concerts',
        'series': 'Garden Rocks',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
    {
        'heading': 'Candlelight Processional',
        'series': 'Candlelight Processional',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission (dining package optional)',
        'narrators': True,
        'fallback_range': True,
    },
    {
        'heading': 'Disney on Broadway Concert Series',
        'series': 'Disney on Broadway',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included with Epcot admission',
    },
]

# Other sections whose text states a range with the year ("The 2026 Events Invitational will be held November 23-27")
DATE_RANGE_EVENTS += [
    {
        'heading': 'ESPN Events Invitational',
        'name': 'ESPN Events Invitational',
        'park': None,
        'requiresTicket': False,
        'priceNote': 'At ESPN Wide World of Sports',
    },
]

# Single dated days ("In 2027, Easter Sunday will be March 28")
SINGLE_DATE_EVENTS = [
    {'heading': 'Easter', 'name': 'Easter Sunday', 'park': None},
    {'heading': 'Mardi Gras', 'name': 'Mardi Gras', 'park': None},
    {'heading': 'Thanksgiving', 'name': 'Thanksgiving', 'park': None},
    {'heading': 'Mother', 'name': "Mother's Day", 'park': None},
]

# Annual observances whose section has no year (or only "the month of April"). The section must
# still exist on the page (warn if not); dates are generated for this year and next.
# "days": None means the whole month, with the month read from "the month of <Month>".
# (Deliberately skipped: Christmas at MK/AK/HS, Holidays at Disney Springs, Holiday Sleigh Rides —
# month-long décor/entertainment that only added daily clutter — and Gay Days, which isn't Disney-sponsored.)
FIXED_EVENTS = [
    {'heading': 'Independence Day', 'name': 'Independence Day fireworks', 'park': 'Magic Kingdom', 'month': 7, 'days': [3, 4]},
    {'heading': 'Bastille Day', 'name': 'Bastille Day', 'park': 'EPCOT', 'month': 7, 'days': [14]},
    {'heading': 'Cinco de Mayo', 'name': 'Cinco de Mayo', 'park': 'EPCOT', 'month': 5, 'days': [5]},
    {'heading': 'Christmas Eve', 'name': 'Christmas Eve', 'park': None, 'month': 12, 'days': [24]},
    {'heading': 'Christmas Eve', 'name': 'Christmas Day', 'park': None, 'month': 12, 'days': [25]},
    {'heading': 'New Years Eve', 'name': "New Year's Eve", 'park': None, 'month': 12, 'days': [31]},
    {'heading': 'New Years Day', 'name': "New Year's Day", 'park': None, 'month': 1, 'days': [1]},
    {'heading': 'Earth Month', 'name': 'Earth Month Celebration', 'park': 'Animal Kingdom', 'month': None, 'days': None},
]

# Page sections we've decided NOT to scrape (substring match, apostrophes ignored). Anything else on
# the page that no list above recognises is reported as "new on the page" after each scrape.
IGNORED_HEADINGS = [
    'walt disney world special events',  # page title
    'overview',
    'dining package',
    'valentines day',
    'chinese new year',
    'christmas at magic kingdom',
    'christmas at animal kingdom',
    'christmas at hollywood studios',
    'holidays at disney springs',
    'holiday sleigh rides',
    'gay days',
]

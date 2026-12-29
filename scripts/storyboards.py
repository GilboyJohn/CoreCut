# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rebuild the original storyboard series. Keep all personal layouts external."""
import json
from pathlib import Path
import sys

CATALOG = Path(__file__).resolve().parents[1] / "src/crates/corecut-host/src/templates/catalog.json"
# Title, topic and shot order on the bundled six-frame contact sheet.
STORIES = [
    ("Street rehearsal", "Dance", "0304"), ("Opening night", "Events", "403140"),
    ("Field notes", "Nature", "21532"), ("A table for two", "Food", "535"),
    ("Walk the coast", "Travel", "12541"), ("On the road", "Travel", "312051"),
    ("How it works", "Tutorial", "5323"), ("Meet the team", "People", "3040350"),
    ("Morning ritual", "Lifestyle", "1523"), ("After hours", "Music", "43041"),
    ("Finish line", "Sport", "0321040"), ("One small change", "Before and after", "23"),
    ("In the workshop", "Craft", "35235"), ("Family album", "People", "302415"),
    ("First look", "Product", "5354"), ("Behind the lens", "Film", "4302135"),
    ("Market day", "Food", "534203"), ("A year together", "Events", "31504123"),
    ("Packing list", "Tutorial", "535152"), ("Still life", "Art", "525"),
    ("The last train", "Film", "14203124"),
]
# Each cut has its own frame, shot duration, transition, camera move and type position.
CUTS = [
    ("Original", "9:16", 1.5, "Cut", 110, 70),
    ("Cinema", "2:1", 3.5, "Fade", 108, 78),
    ("Sunset", "16:9", 2.8, "Iris", 116, 64),
    ("Mono", "1:1", 2.2, "Wipe", 101, 32),
    ("Paper", "4:5", 3, "Slide", 111, 26),
    ("Vivid", "9:16", 1, "Push in", 129, 47),
    ("Marine", "3:4", 2.4, "Rise", 108, 74),
    ("Velvet", "4:5", 3.2, "Fade", 114, 40),
    ("Archive", "16:9", 3, "Blinds", 107, 80),
    ("Linen", "1:1", 2.5, "Fade", 102, 27),
    ("Carbon", "2:1", 1.4, "Slide", 118, 50),
    ("Citrus", "9:16", 1.8, "Wipe", 122, 28),
    ("Dusk", "16:9", 4, "Fade", 110, 76),
    ("Quartz", "3:4", 2, "Blinds", 105, 26),
    ("Porcelain", "4:5", 3.6, "Iris", 115, 31),
    ("Cobalt", "9:16", 1.2, "Slide", 121, 62),
    ("Sand", "2:1", 2.6, "Wipe", 111, 20),
    ("Lush", "1:1", 2.4, "Rise", 117, 72),
    ("Silver", "3:4", 3.3, "Fade", 113, 29),
    ("Ink", "4:5", 1.6, "Cut", 108, 62),
    ("Rose", "9:16", 2.7, "Iris", 114, 34),
    ("Mist", "16:9", 3.8, "Rise", 105, 40),
    ("Amber", "3:4", 1.9, "Push in", 120, 67),
    ("Newsprint", "1:1", 1.3, "Blinds", 105, 38),
]


def recipes():
    for i, (scene, category, order) in enumerate(STORIES):
        for j, (look, ratio, beat, transition, zoom, y) in enumerate(CUTS):
            # Offset the first shot to suit the opening frame. Keep titles editable.
            start = j % len(order)
            yield dict(name=f"{scene} · {look}", category=category,
                       art=list(map(int, order[start:] + order[:start])),
                       seconds=round(beat + i / 30, 3), transition=transition,
                       zoom=zoom, look=look, ratio=ratio, title=scene.upper(), y=y,
                       font="serif" if j in {1, 4, 7, 8, 9, 14, 18, 20} else "sans-serif")


# These are individual edits, not look variants. Each line of action names
# a bundled sample (0 dancer, 1 road, 2 hike, 3 pool, 4 city, 5 horizon),
# seconds, end zoom and, after the opener, an entrance and optional text.
# All timings land on whole frames at the desktop starter rate of 30 fps.
SANS, SERIF, MONO = "sans-serif", "serif", "monospace"


def sequence(name, category, ratio, look, y, font, title, opener, *shots):
    cuts = []
    for _, _, zoom, transition, *cue in shots:
        change = dict(transition=transition, zoom=zoom)
        if cue:
            change["text"], = cue
        cuts.append(change)
    # The wide editor also offers a single-clip treatment from each story.
    # Keep the opening zoom and a representative transition for that use.
    move = next((c["transition"] for c in cuts if c["transition"] != "Cut"), "Cut")
    return dict(name=name, category=category, art=[s[0] for s in (opener, *shots)],
                seconds=opener[1], durations=[s[1] for s in (opener, *shots)],
                transition=move, zoom=opener[2], look=look, ratio=ratio, title=title,
                y=y, font=font, cuts=cuts)


SEQUENCES = [
    # Recaps. Keep a long hold after the fast inserts to land each story.
    sequence("Creator week in review", "Recap", "9:16", "Sunroom", 71, SANS, "My week",
             (0, 1.8, 106), (1, .7, 116, "Slide"), (3, .6, 100, "Cut"), (4, .8, 112, "Cut"),
             (2, 1.3, 105, "Wipe", "Midweek"), (0, 1.7, 114, "Cut"), (5, 2.5, 102, "Fade", "The weekend")),
    sequence("Camera roll rewind", "Recap", "4:5", "Halftone", 24, MONO, "Last night",
             (4, 1.4, 109), (0, .5, 124, "Cut"), (3, .5, 113, "Cut"), (1, .5, 106, "Cut"),
             (5, 1.8, 104, "Blinds", "Earlier"), (1, .6, 110, "Cut"), (3, .6, 121, "Cut"),
             (0, .6, 126, "Cut"), (4, 1.6, 100, "Iris")),
    sequence("Studio day recap", "Recap", "3:4", "Gallery", 74, SERIF, "Studio day",
             (3, 2.2, 112), (0, 1.1, 100, "Cut"), (2, .9, 109, "Cut"),
             (0, 3.1, 106, "Rise", "The take"), (4, 1.4, 117, "Cut"), (5, 2, 101, "Fade", "Wrap")),
    sequence("A year in seasons", "Recap", "16:9", "Honey", 72, SERIF, "One year",
             (5, 2, 104), (2, 2.6, 112, "Fade", "Spring"), (3, 1.5, 108, "Slide", "Summer"),
             (0, 1, 101, "Cut"), (1, 2.2, 107, "Wipe", "Autumn"), (4, 3, 104, "Fade", "Winter")),

    # Travel. Let the establishing views run longer than the journey between them.
    sequence("Ferry at dawn", "Travel", "2:1", "Sea glass", 75, SERIF, "First ferry",
             (1, 3.4, 107), (4, 1.2, 113, "Cut"), (3, 1.6, 106, "Slide"),
             (5, 4.7, 102, "Fade", "Out to sea"), (2, 3.3, 108, "Cut")),
    sequence("A city on foot", "Travel", "9:16", "Night bus", 23, MONO, "On foot",
             (4, 1.6, 117), (1, .8, 104, "Wipe"), (0, .8, 110, "Cut"), (3, 2.2, 100, "Cut", "Lunch stop"),
             (1, .9, 116, "Rise"), (5, 1.1, 101, "Cut"), (4, 2.3, 106, "Fade", "Last train")),
    sequence("To the summit", "Travel", "3:4", "Slate", 27, SANS, "Trailhead",
             (1, 2.4, 103), (2, 1.6, 108, "Rise"), (0, 1.2, 114, "Cut"), (3, .8, 119, "Cut"),
             (2, 3.5, 105, "Push in", "Above the trees"), (5, 4.2, 100, "Fade")),
    sequence("Roadside postcards", "Travel", "1:1", "Sienna", 68, SERIF, "On the way",
             (1, 2, 110), (2, 2.8, 100, "Slide", "Stop one"), (1, .7, 119, "Cut"),
             (3, 2.8, 103, "Slide", "Stop two"), (1, .7, 124, "Cut"), (4, 3.2, 108, "Slide", "After dark")),

    # Dance. Alternating angles and full-body holds, with no bundled audio.
    sequence("Eight count combo", "Dance", "9:16", "Hard light", 24, SANS, "Eight counts",
             (0, 2, 100), (4, .5, 113, "Cut"), (0, .5, 106, "Cut"), (3, .5, 119, "Cut"),
             (0, .5, 100, "Cut"), (4, 1, 112, "Push in"), (0, 1, 102, "Cut"), (0, 4, 100, "Wipe", "All together")),
    sequence("Dance mirror drill", "Dance", "16:9", "Pearl", 76, MONO, "Mirror drill",
             (0, 1.6, 102), (2, 3.2, 116, "Cut", "Footwork"), (0, 3.2, 100, "Cut", "Full body"),
             (4, .8, 123, "Slide"), (0, 6.4, 100, "Cut", "Your turn")),
    sequence("Pass the beat", "Dance", "4:5", "Cherry", 68, SANS, "Pass it on",
             (0, 1.8, 107), (3, .9, 116, "Slide"), (2, .9, 101, "Cut"), (4, .9, 122, "Slide"),
             (1, .9, 115, "Cut"), (0, 2.7, 103, "Slide", "Back to you")),
    sequence("Floor solo", "Dance", "9:16", "Woodcut", 19, SERIF, "Solo",
             (4, 1.5, 118), (0, 5, 101, "Iris"), (3, .5, 126, "Cut"), (0, 1, 112, "Cut"),
             (4, .5, 120, "Cut"), (0, 2.5, 100, "Cut", "Hold")),

    # Portraits. Spare upper or lower thirds keep faces clear.
    sequence("Three portrait moods", "Portrait", "4:5", "Chalk", 77, SERIF, "Quiet",
             (2, 2.8, 108), (0, 1.7, 114, "Fade", "In motion"), (4, 3.1, 102, "Iris", "After hours")),
    sequence("Self portrait session", "Portrait", "3:4", "Desk lamp", 21, MONO, "Self portrait",
             (0, 1.9, 101), (3, .6, 119, "Cut"), (0, 1.4, 109, "Cut"), (4, .6, 120, "Cut"),
             (0, 2.9, 104, "Blinds", "The keeper")),
    sequence("Maker in focus", "Portrait", "16:9", "Orchard", 73, SERIF, "The maker",
             (0, 3.2, 105), (3, 2.6, 114, "Cut", "At work"), (2, 1.3, 100, "Cut"),
             (3, 1.8, 119, "Cut"), (0, 4.1, 104, "Fade")),
    sequence("Old friends", "Portrait", "1:1", "Honey", 74, SANS, "Back then",
             (2, 2.7, 110), (0, 2.7, 101, "Wipe", "Today"), (1, 1, 116, "Slide"),
             (4, 1, 115, "Cut"), (5, 2.2, 103, "Fade", "Still us")),

    # Products. Short detail views surround a longer demonstration.
    sequence("Unbox and use", "Product", "9:16", "Gallery", 70, SANS, "Unboxed",
             (3, 1.5, 109), (0, .8, 102, "Wipe"), (1, .5, 115, "Cut"), (4, .7, 121, "Cut"),
             (0, 3.6, 104, "Rise", "In use"), (3, 2, 112, "Fade")),
    sequence("Product comparison", "Product", "16:9", "Trackside", 76, MONO, "Side by side",
             (3, 1.7, 100), (2, 3.5, 106, "Slide", "Option A"), (1, 3.5, 106, "Slide", "Option B"),
             (3, 1.4, 118, "Cut"), (0, 2.8, 101, "Fade", "Which fits?")),
    sequence("Color drop", "Product", "1:1", "Cherry", 29, SANS, "New shades",
             (5, 1.3, 105), (2, 1.2, 114, "Wipe", "Sky"), (3, 1.2, 114, "Wipe", "Coral"),
             (4, 1.2, 114, "Wipe", "Midnight"), (0, 2.1, 103, "Iris")),
    sequence("Details up close", "Product", "4:5", "Pearl", 72, SERIF, "Up close",
             (3, 2.1, 123), (2, 1.3, 117, "Cut"), (4, 1.5, 112, "Cut"),
             (0, 3.8, 100, "Fade", "The full view")),

    # Sports. An insert at the change of direction separates replay from action.
    sequence("Race day recap", "Sports", "16:9", "Hard light", 69, SANS, "Race day",
             (1, 2.2, 108), (0, 1.2, 116, "Cut", "Get set"), (2, .6, 125, "Push in"),
             (1, .6, 117, "Cut"), (0, .6, 109, "Cut"), (2, 2.3, 111, "Slide"),
             (0, 2.8, 102, "Cut", "Across the line")),
    sequence("Goal replay", "Sports", "9:16", "Trackside", 23, MONO, "The shot",
             (0, 2.5, 105), (3, .6, 124, "Cut"), (4, 1.5, 101, "Cut", "Replay"),
             (0, 3.8, 119, "Blinds"), (2, 1.2, 108, "Cut")),
    sequence("Court practice", "Sports", "4:5", "Slate", 22, SANS, "Court drills",
             (4, 1.9, 106), (0, 4, 100, "Cut", "Left side"), (1, .8, 117, "Slide"),
             (0, 4, 100, "Cut", "Right side"), (3, 1.5, 109, "Cut"), (0, 3, 103, "Wipe", "Both sides")),
    sequence("Hill sprint", "Sports", "9:16", "Orchard", 70, SANS, "The climb",
             (2, 2.4, 104), (1, 1.6, 111, "Rise"), (0, 1.2, 113, "Cut"), (2, .8, 117, "Cut"),
             (0, .4, 127, "Cut"), (5, 3.6, 101, "Iris", "At the top")),

    # Business. Leave room for speech, directions and the closing invitation.
    sequence("Fifteen second pitch", "Business", "9:16", "Gallery", 73, SANS, "The problem",
             (0, 3, 106), (3, 2, 111, "Cut"), (2, 4, 103, "Rise", "Our approach"),
             (1, 1.5, 115, "Cut"), (4, 1.5, 107, "Cut"), (0, 3, 100, "Fade", "Get in touch")),
    sequence("Pack an order", "Business", "4:5", "Honey", 24, SERIF, "Packing day",
             (3, 1.6, 108), (2, 1, 118, "Cut"), (0, .7, 104, "Cut"), (5, 1.8, 111, "Wipe", "A note inside"),
             (3, .8, 116, "Cut"), (1, 2.2, 106, "Slide", "On its way")),
    sequence("Team handoff", "Business", "16:9", "Sunroom", 76, SANS, "Our process",
             (0, 2.8, 103), (3, 3, 111, "Slide", "Design"), (2, 2.4, 108, "Slide", "Build"),
             (4, 2.5, 106, "Slide", "Review"), (0, 3.3, 101, "Fade", "Delivery")),
    sequence("Pop-up invitation", "Business", "1:1", "Cherry", 65, SANS, "Pop-up shop",
             (4, 1.8, 114), (3, .8, 121, "Iris"), (0, .9, 106, "Cut"), (2, .8, 110, "Cut"),
             (1, 2.8, 105, "Rise", "This weekend"), (4, 2.6, 100, "Cut", "See you there")),

    # Real estate. Slow moves and still holds make it possible to follow a room.
    sequence("Apartment walk-through", "Real estate", "16:9", "Gallery", 77, SANS, "Step inside",
             (1, 3.2, 104), (0, 2.8, 105, "Slide", "The entry"), (3, 4.5, 107, "Cut", "Living space"),
             (2, 3.7, 105, "Wipe", "The kitchen"), (5, 4.2, 101, "Fade", "The view")),
    sequence("Open house reel", "Real estate", "9:16", "Sunroom", 74, SERIF, "Open house",
             (3, 2.6, 108), (1, 1.7, 100, "Cut"), (2, 2, 104, "Rise"), (0, 1.4, 108, "Cut"),
             (5, 2.3, 103, "Fade"), (4, 3.5, 100, "Cut", "Book a tour")),
    sequence("Indoor outdoor living", "Real estate", "2:1", "Sea glass", 69, SERIF, "From inside",
             (0, 3.8, 105), (1, 2.1, 108, "Cut"), (3, 4.8, 104, "Slide", "To the terrace"),
             (5, 5.4, 101, "Fade")),
    sequence("Room renovation", "Real estate", "4:5", "Chalk", 22, MONO, "Before",
             (4, 2.5, 100), (3, 1, 117, "Cut"), (0, 1.4, 109, "Cut", "In progress"),
             (2, .7, 121, "Cut"), (1, .7, 119, "Cut"), (5, 4.4, 100, "Wipe", "After")),

    # Film. Hold the frame on the title or credit, then move into the scene.
    sequence("Cold open", "Film", "2:1", "Night bus", 66, SERIF, "Night shift",
             (4, 4.5, 103), (1, 1, 116, "Cut"), (0, .6, 122, "Cut"), (4, .4, 125, "Cut"),
             (5, 3.4, 100, "Fade", "The next day"), (2, 5.2, 106, "Cut")),
    sequence("Opening credits", "Film", "16:9", "Woodcut", 78, SERIF, "A short film",
             (5, 3.6, 101), (1, 3.2, 106, "Fade", "Starring"), (0, 2.8, 105, "Cut"),
             (3, 3.4, 102, "Fade", "Directed by"), (4, 4.6, 108, "Fade", "Nightfall")),
    sequence("Found footage", "Film", "3:4", "Halftone", 25, MONO, "Tape one",
             (1, 2.1, 114), (4, .5, 127, "Cut"), (2, 2.9, 103, "Blinds", "Tape two"),
             (0, .9, 108, "Cut"), (3, .6, 122, "Cut"), (4, 3.7, 109, "Blinds", "End of tape")),
    sequence("Coastal prologue", "Film", "2:1", "Sienna", 32, SERIF, "Low tide",
             (5, 5.6, 104), (2, 3, 108, "Cut"), (0, 1.7, 111, "Cut"),
             (1, 4.2, 102, "Fade"), (5, 3.5, 100, "Cut", "Chapter one")),

    # Events. Establish the place, the people, then the moment they came for.
    sequence("Doors open", "Events", "9:16", "Night bus", 70, SANS, "Doors open",
             (4, 1.8, 110), (1, .6, 117, "Slide"), (3, .6, 112, "Cut"), (0, 2.4, 106, "Rise", "On stage"),
             (4, .8, 123, "Cut"), (0, 1.8, 101, "Cut"), (5, 2.2, 104, "Fade", "Good night")),
    sequence("Wedding keepsake", "Wedding", "4:5", "Pearl", 72, SERIF, "Our day",
             (3, 3.2, 108), (0, 2.5, 103, "Fade"), (1, 1.8, 106, "Cut"),
             (5, 3.6, 102, "Iris", "I do"), (4, 2.2, 109, "Cut"), (0, 4.2, 101, "Fade", "Together")),
    sequence("Birthday wish", "Events", "1:1", "Sunroom", 26, SERIF, "Make a wish",
             (0, 2.5, 108), (3, 1.1, 118, "Cut"), (4, 1.1, 116, "Cut"),
             (5, 2, 104, "Iris", "Candles out"), (0, 3, 102, "Fade", "Happy birthday")),
    sequence("Festival highlights", "Events", "16:9", "Hard light", 72, SANS, "Festival day",
             (2, 1.8, 104), (1, .8, 116, "Wipe"), (3, .7, 120, "Cut"), (0, 1.2, 105, "Cut"),
             (4, 1.4, 109, "Blinds", "Night set"), (0, .5, 116, "Cut"), (3, .5, 124, "Cut"),
             (4, 2.6, 102, "Fade")),

    # Podcast. Keep the frame steady during speech and use plain cuts for replies.
    sequence("Podcast cold start", "Podcast", "9:16", "Slate", 74, SANS, "This week",
             (0, 4.2, 100), (4, 1.3, 111, "Cut"), (3, .7, 116, "Cut"),
             (0, 7.8, 104, "Cut", "On the show")),
    sequence("Two guest exchange", "Podcast", "16:9", "Desk lamp", 78, MONO, "In conversation",
             (3, 2.3, 103), (0, 5, 100, "Fade", "First guest"), (2, 5.5, 100, "Cut", "Second guest"),
             (0, 3.8, 102, "Cut"), (2, 4.4, 103, "Cut")),
    sequence("Question and answer", "Podcast", "4:5", "Gallery", 23, SANS, "You asked",
             (4, 2.4, 106), (0, 8.5, 101, "Wipe", "Our answer"), (3, 2, 111, "Cut"),
             (0, 4.3, 100, "Cut")),
    sequence("Guest quote teaser", "Podcast", "1:1", "Woodcut", 73, SERIF, "A short clip",
             (0, 5.6, 104), (2, 1.4, 108, "Cut"), (0, 6.2, 100, "Cut"),
             (4, 3, 106, "Fade", "Full episode")),

    # Social. Alternate viewpoints, then hold on the reply or outcome.
    sequence("Reaction exchange", "Social", "9:16", "Cherry", 24, SANS, "My take",
             (0, 2.1, 107), (2, 1.4, 113, "Slide", "Your turn"), (0, .7, 124, "Cut"),
             (2, .9, 101, "Cut"), (0, 2.4, 108, "Slide", "Plot twist")),
    sequence("Pick a side", "Social", "1:1", "Trackside", 76, MONO, "Which one?",
             (4, 1.5, 106), (2, 2, 103, "Slide", "Mountains"), (5, 2, 103, "Slide", "Sea"),
             (2, .7, 113, "Cut"), (5, .7, 113, "Cut"), (0, 2, 100, "Wipe", "You decide")),
    sequence("Then versus now", "Social", "3:4", "Sienna", 67, SERIF, "Then",
             (1, 2.6, 102), (4, 2.6, 102, "Wipe", "Now"), (3, .9, 111, "Cut"),
             (5, .9, 111, "Wipe"), (2, 1.2, 106, "Cut"), (0, 2.4, 103, "Wipe", "Still here")),
    sequence("Pass the camera", "Social", "9:16", "Sea glass", 69, SANS, "Your view",
             (2, 1.8, 112), (0, 1.5, 106, "Slide"), (3, 1.2, 123, "Cut"), (4, 1.5, 106, "Slide"),
             (1, 1.2, 123, "Cut"), (5, 1.5, 106, "Slide"), (2, 2.1, 100, "Fade", "Back to me")),

    # Food. Match the prep rhythm and allow a pause for the finished plate.
    sequence("Breakfast in a pan", "Food", "9:16", "Honey", 26, SERIF, "Breakfast",
             (5, 1.7, 106), (3, 1.4, 119, "Cut", "Prep"), (0, .6, 111, "Cut"), (2, .6, 112, "Cut"),
             (4, 2.4, 104, "Rise", "Cook"), (3, 2.8, 112, "Fade", "Serve")),
    sequence("Coffee pour", "Food", "4:5", "Desk lamp", 24, MONO, "Morning brew",
             (3, 1.5, 110), (0, .7, 118, "Cut"), (4, 1.3, 108, "Cut"),
             (5, 4.8, 103, "Fade", "Slow pour"), (3, 2.4, 115, "Cut")),
    sequence("Three course menu", "Food", "1:1", "Orchard", 73, SERIF, "Tonight",
             (4, 1.6, 102), (3, 2.5, 109, "Rise", "To start"), (0, 3.2, 106, "Rise", "The main"),
             (5, 2.7, 111, "Rise", "Something sweet")),
    sequence("Night market bites", "Food", "9:16", "Night bus", 69, SANS, "Night market",
             (4, 1.9, 105), (1, .7, 116, "Slide"), (3, 1, 124, "Cut"), (0, 1.4, 103, "Cut"),
             (4, .6, 117, "Wipe"), (3, .9, 122, "Cut"), (0, 2.7, 108, "Iris", "First bite")),

    # Lessons. Steady demonstration shots with a second pass or a practice cue.
    sequence("Three step lesson", "Tutorial", "16:9", "Gallery", 77, SANS, "A quick guide",
             (0, 2, 100), (3, 4.6, 105, "Wipe", "1. Set up"), (2, 6.4, 100, "Cut", "2. Practice"),
             (4, 4.8, 105, "Cut", "3. Check"), (0, 3, 102, "Fade", "Try it yourself")),
    sequence("Fix a common mistake", "Tutorial", "9:16", "Trackside", 24, SANS, "Watch closely",
             (3, 2.3, 113), (0, 3.6, 100, "Cut", "The mistake"), (4, 1, 123, "Push in"),
             (0, 4.8, 104, "Cut", "The fix")),
    sequence("Quiz with a pause", "Tutorial", "1:1", "Halftone", 68, MONO, "Quick quiz",
             (2, 3, 104), (1, 1, 100, "Cut", "3"), (3, 1, 108, "Cut", "2"),
             (4, 1, 116, "Cut", "1"), (5, 3.6, 105, "Iris", "The answer")),
    sequence("Before the edit", "Tutorial", "4:5", "Slate", 71, MONO, "Raw footage",
             (0, 3.3, 100), (3, 1.8, 112, "Slide", "Crop"), (2, 2, 107, "Cut", "Color"),
             (4, 2.1, 114, "Cut", "Timing"), (0, 3.5, 106, "Slide", "Final edit")),

    # Fashion. Repeated source positions allow matching stances and detail shots.
    sequence("Outfit switch", "Fashion", "9:16", "Hard light", 20, SANS, "Three looks",
             (0, 1.6, 100), (1, 1.4, 104, "Wipe", "Morning"), (3, .5, 121, "Cut"),
             (2, 1.4, 104, "Wipe", "Afternoon"), (5, .5, 121, "Cut"), (4, 2.2, 104, "Wipe", "Evening")),
    sequence("Style the details", "Fashion", "3:4", "Chalk", 73, SERIF, "The details",
             (3, 1.9, 117), (4, .8, 128, "Cut"), (5, 1.3, 114, "Cut"),
             (0, 3.7, 100, "Rise", "The whole look")),
    sequence("Runway turn", "Fashion", "9:16", "Pearl", 27, SERIF, "On the runway",
             (0, 3, 103), (3, .8, 118, "Cut"), (2, 1.1, 112, "Cut"),
             (0, 2.2, 100, "Slide", "The turn"), (4, 1.6, 106, "Fade")),
    sequence("Capsule wardrobe", "Fashion", "4:5", "Sunroom", 23, MONO, "One piece",
             (3, 2, 111), (0, 1.6, 100, "Cut", "For work"), (3, .6, 120, "Cut"),
             (2, 1.6, 100, "Cut", "For travel"), (3, .6, 115, "Cut"),
             (4, 2.6, 102, "Iris", "For a night out")),

    # Craft and the outdoors. Longer holds keep process and scenery legible.
    sequence("From sketch to print", "Craft", "4:5", "Woodcut", 71, SERIF, "First lines",
             (5, 2.2, 109), (0, 1.8, 115, "Cut"), (3, 2.6, 104, "Wipe", "Inking"),
             (4, 1.2, 118, "Cut"), (2, 3.8, 101, "Blinds", "The print")),
    sequence("Pottery wheel", "Craft", "1:1", "Sienna", 26, SERIF, "Clay",
             (2, 1.9, 111), (0, 4.6, 105, "Iris", "On the wheel"), (3, 1.4, 119, "Cut"),
             (4, 1.9, 107, "Fade", "Into the kiln"), (5, 3.1, 104, "Iris")),
    sequence("Weather rolling in", "Nature", "2:1", "Sea glass", 72, MONO, "Clear skies",
             (5, 4.5, 103), (1, 2.8, 107, "Fade"), (2, 5.3, 104, "Fade", "Cloud cover"),
             (4, 2.4, 109, "Cut"), (5, 4.6, 100, "Fade", "After the storm")),
    sequence("Garden through the day", "Nature", "3:4", "Orchard", 27, SERIF, "First light",
             (5, 3.1, 104), (3, 1.7, 117, "Cut"), (0, 2.2, 107, "Rise", "High noon"),
             (2, 1.6, 112, "Cut"), (1, 3.8, 102, "Fade", "Evening shade")),
]


if __name__ == "__main__":
    catalog = json.loads(CATALOG.read_text(encoding="utf8"))
    cards = catalog["templates"]
    assert len(cards) >= 32 and all(t.get("grid") for t in cards[-8:])
    variants = list(recipes())
    assert len({(x["seconds"], x["look"], x["ratio"], x["transition"])
                for x in variants}) == 504
    assert len({tuple(x["durations"]) for x in SEQUENCES}) == len(SEQUENCES)
    generated = SEQUENCES + variants
    assert all(x["look"] in catalog["looks"] for x in generated)
    expected = cards[:24] + generated + cards[-8:]
    assert len({t["name"] for t in expected}) == len(expected)
    if "--check" in sys.argv:
        assert cards == expected, "Refresh the storyboards"
    else:
        lines = CATALOG.read_text(encoding="utf8").splitlines()
        # Refuse to overwrite unrelated hand-authored templates in the generated range.
        names = {x["name"] for x in generated}
        assert all(t["name"] in names for t in cards[24:-8]), "Unexpected template in generated range"
        positions = [i for i, line in enumerate(lines) if line.strip().startswith('{"name":')]
        assert len(positions) == len(cards), "Expected one template per line"
        lines[positions[24]:positions[-8]] = [
            "    " + json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "," for x in generated
        ]
        updated = "\n".join(lines) + "\n"
        assert json.loads(updated)["templates"] == expected
        CATALOG.write_text(updated, encoding="utf8", newline="\n")

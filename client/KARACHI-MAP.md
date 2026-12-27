# Karachi facility directory

The public directory is a separate OpenStreetMap extract and is not the SehatSlot partner database. Do not use directory IDs to book appointments. Partner records come from /api/public/hospitals. Only approved facilities with valid coordinates inside the map bounds get partner pins. The owner should verify their location before onboarding.

Source data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright), [Pakistan extract from Geofabrik](https://download.geofabrik.de/asia/pakistan.html). The derived database [karachi-directory.json](public/karachi-directory.json) is distributed under the same ODbL 1.0 terms. The original extract used for this snapshot had MD5 1aefab07cb3bbddbd5ef080bc3fec3b4.

The bounding rectangle runs from 24.735, 66.86 to 25.12, 67.37. It covers the urban area, not an administrative boundary. Coordinates are point features or averages of way nodes, not verified entrances. Only named nodes and ways tagged amenity or healthcare as clinic or hospital are included. A facility may be missing, outdated or represented twice. Search uses local names and nearby facilities within 3 km of a matched neighbourhood centre. It does not request a user location.

Refresh the extract periodically and check [OSM tile usage requirements](https://operations.osmfoundation.org/policies/tiles/) before increasing traffic. The public tile service is best effort. No bulk tile downloads or offline prefetching.

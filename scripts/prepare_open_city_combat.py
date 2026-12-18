"""Regenerate combat clips on the offline donor rigs, without running the app.

Then run rig_open_city_npcs.mjs to refresh the runtime player and all 20 NPCs.
"""
from build_open_city_assets import add_character_actions

if __name__ == '__main__':
    for character in ('hero', 'courier', 'runner'):
        add_character_actions(character)
        print(f'Prepared combat clips: {character}')

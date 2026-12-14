import plotly.graph_objects as go

from dara.components.plotting.plotly.plotly import Plotly
from dara.components.plotting.plotly.themes import dark_theme, light_theme


def test_map_colours_work_in_both_schemes():
    # Plotly's stock template paints land light blue, which glares on a dark page
    neutral = light_theme['layout']['geo']
    assert dark_theme['layout']['geo'] == neutral
    assert dark_theme['layout']['geo'] is not neutral

    figure = go.Figure(go.Scattergeo(lon=[0], lat=[0]))
    Plotly(figure=figure)
    geo = figure.to_dict()['layout']['template']['layout']['geo']
    assert geo == {**geo, **neutral}
    # Lakes keep Plotly's white; the browser swaps it for the dark page background
    assert geo['lakecolor'] == 'white'

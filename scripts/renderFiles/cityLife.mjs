// The city's bus stop sign (render/cityLife.js: a post with its sign at each of the buses' stops) as a library object
// (WP-L): the post and the sign on it, square to the kerb as the code turned it. Its traffic signal is a file already
// (props/signs/traffic-signal); its cars are the families' files (render/carBodies.js).
export default {
  source: 'src/render/cityLife.js',
  rev: 'b624eaa5',
  objects: [
    {
      id: 'props/signs/bus-stop',
      name: 'Bus stop sign',
      tags: ['bus stop', 'sign', 'post', 'street', 'city'],
      category: 'Props',
      kg: 30,
      notes: 'A bus stop: a steel post, 2.6 m, with its yellow square sign near the top, the sign’s face along ±x (to the road and the pavement). Drawn at each of the city’s bus stops (render/cityLife.js), the post on the pavement, the sign turned to the road.',
      pieces: ({ mod, THREE }) => {
        const R = new mod.CityLifeRenderer(new THREE.Group());
        const sign = R.stopSigns.geometry.clone().rotateY(Math.PI / 2).translate(0, 2.45, 0);
        return [['Post', R.stopPosts.geometry.clone(), R.stopPosts.material, 'steel'], ['Sign', sign, R.stopSigns.material, 'steel']];
      },
    },
  ],
};

import * as THREE from "three";

/**
 * How long the wind has been blowing, seconds. Whatever moves in it (grass,
 * leaves, water) has this for a uniform, and the picture moves it on once a
 * frame.
 */
export const breeze = { value: 0 };

/**
 * Who is stood in the grass, up to four of them. x and y are where on the
 * ground that is (the world's x and z), z how high the ground is, and w how
 * far round them it is trodden down, metres. A w of nought is nobody.
 */
export const treaders = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] };

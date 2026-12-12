declare namespace google {
  namespace maps {
    interface LatLngLiteral {
      lat: number;
      lng: number;
    }

    class LatLng {
      constructor(lat: number, lng: number);
      lat(): number;
      lng(): number;
    }

    class LatLngBounds {
      getNorthEast(): LatLng;
      getSouthWest(): LatLng;
    }

    interface PolylineOptions {
      strokeColor?: string;
      strokeWeight?: number;
      strokeOpacity?: number;
    }

    class Polyline {
      setOptions(options: PolylineOptions): void;
      setMap(map: unknown): void;
      getMap(): unknown;
    }

    type TravelModeString = 'DRIVING' | 'BICYCLING' | 'TRANSIT' | 'WALKING';

    namespace marker {
      class AdvancedMarkerElement {
        position?: LatLngLiteral | LatLng | null;
      }
    }

    namespace places {
      class AutocompleteSessionToken {}

      interface Place {
        id?: string;
        formattedAddress?: string;
        location?: LatLng | null;
        viewport?: LatLngBounds | null;
        fetchFields(options: { fields: string[] }): Promise<{ place: Place }>;
      }

      interface PlacePrediction {
        placeId?: string;
        text: { text: string };
        toPlace(): Place;
      }

      interface AutocompleteSuggestion {
        placePrediction?: PlacePrediction;
      }

      interface AutocompleteRequest {
        input: string;
        sessionToken?: AutocompleteSessionToken;
        language?: string;
        region?: string;
        includedRegionCodes?: string[];
        includedPrimaryTypes?: string[];
        origin?: LatLng | LatLngLiteral;
        locationBias?: unknown;
        locationRestriction?: unknown;
      }

      class AutocompleteSuggestion {
        static fetchAutocompleteSuggestions(
          request: AutocompleteRequest
        ): Promise<{ suggestions: AutocompleteSuggestion[] }>;
      }
    }

    namespace routes {
      interface ComputeRoutesRequest {
        origin: string | LatLngLiteral;
        destination: string | LatLngLiteral;
        travelMode?: TravelModeString;
        fields?: string[];
      }

      interface Route {
        distanceMeters?: number;
        durationMillis?: number;
        viewport?: LatLngBounds;
        createPolylines(): Polyline[];
      }

      class Route {
        static computeRoutes(
          request: ComputeRoutesRequest
        ): Promise<{ routes: Route[] }>;
      }
    }
  }
}
